// 기기 간 동기화 시험(sync-p2p · sync-p2p-stale)이 띄우는 신호 릴레이. 돌려주는 값: { srv, port, events }
'use strict'
const http = require('http'), crypto = require('crypto')

// ---- 아주 작은 Nostr 릴레이: REQ(kinds · #x · since) · EVENT를 받아 맞는 구독에 보낸다(서명 확인은 하지 않는다) ----
function relay() {
  const subs = new Set(), events = []
  const srv = http.createServer()
  srv.on('upgrade', (req, sock) => {
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
    sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n')
    const client = { sock, subs: new Map() }
    const send = (obj) => {
      const p = Buffer.from(JSON.stringify(obj)), n = p.length
      const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b })()])
      try { sock.write(Buffer.concat([head, p])) } catch {}
    }
    client.send = send
    subs.add(client)
    let buf = Buffer.alloc(0)
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d])
      for (;;) {
        if (buf.length < 2) return
        const op = buf[0] & 15, masked = buf[1] & 128
        let len = buf[1] & 127, off = 2
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4 } else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10 }
        const mk = masked ? buf.subarray(off, off + 4) : null
        if (masked) off += 4
        if (buf.length < off + len) return
        const pay = Buffer.from(buf.subarray(off, off + len)); buf = buf.subarray(off + len)
        if (mk) for (let i = 0; i < pay.length; i++) pay[i] ^= mk[i & 3]
        if (op === 8) { subs.delete(client); sock.end(); return }
        if (op !== 1) continue
        let m; try { m = JSON.parse(pay.toString()) } catch { continue }
        if (m[0] === 'REQ') client.subs.set(m[1], m[2])
        else if (m[0] === 'EVENT') {
          const ev = m[1]
          events.push(ev)
          send(['OK', ev.id, true, ''])
          for (const c of subs) for (const [id, f] of c.subs) {
            if (f.kinds && !f.kinds.includes(ev.kind)) continue
            if (f['#x'] && !ev.tags.some((t) => t[0] === 'x' && f['#x'].includes(t[1]))) continue
            c.send(['EVENT', id, ev])
          }
        }
      }
    })
    sock.on('close', () => subs.delete(client)); sock.on('error', () => subs.delete(client))
  })
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, port: srv.address().port, events })))
}
module.exports = relay
