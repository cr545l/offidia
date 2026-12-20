// ---- 수식 편집 창 ------------------------------------------------------------------------
// 속성 메뉴의 [수식 편집…]이 연다(이슈 #15, 노션의 수식 편집 창처럼).
//  위: 식 입력칸(글자에 색을 입히고 틀린 자리에 물결 밑줄) · 미리 볼 행과 그 행의 결과
//  아래: 왼쪽 목록(속성 · 연산자 · 함수 갈래별, 찾기) · 오른쪽 설명과 예시(예시의 결과는 직접 계산한다)
// 식을 쓰는 동안 커서 앞 낱말로 목록을 좁힌다: ↑↓로 고르고 Tab · Enter로 넣는다(Esc는 좁히기만 끈다).
// 커서가 함수 괄호 안에 있으면 그 함수의 설명을 보인다.
// [완료] · Ctrl+Enter · 바깥 누르기 · Esc는 반영하고 닫는다(예전 속성 메뉴 편집칸처럼). [취소]만 버린다.

// ---- 목록과 설명 --------------------------------------------------------------------------
// fxDoc(갈래, 이름, 보여 줄 꼴, 설명, 예시 식…). 이름은 식에 넣는 낱말이고(함수는 "이름()"으로 넣는다), 예시의 결과는 창이 직접 계산한다.
// 꼴을 번역해도 함수 이름 · 기호 · 따옴표 안 단위는 그대로 둔다(식에 쓰는 낱말이다). 예시 식에는 한글을 쓰지 않는다(번역하지 않으므로).
// 수식 엔진(db-formula.js)에 함수를 더하면 여기에도 더한다 — tests/db-formula-editor.test.js가 빠진 것을 알린다.
const fxDoc = (cat, name, sig, desc, ...ex) => ({ cat, name, sig, desc, ex })
const FX_DOCS = [
  fxDoc('op', '+', 'a + b', tt('두 수를 더합니다. 한쪽이 글자면 둘을 이어 붙입니다.'), '3 + 2', '"Hello, " + "world"'),
  fxDoc('op', '-', 'a - b', tt('앞의 수에서 뒤의 수를 뺍니다.'), '10 - 4'),
  fxDoc('op', '*', 'a * b', tt('두 수를 곱합니다.'), '6 * 7'),
  fxDoc('op', '/', 'a / b', tt('앞의 수를 뒤의 수로 나눕니다.'), '7 / 2'),
  fxDoc('op', '%', 'a % b', tt('나눈 나머지를 구합니다.'), '7 % 3'),
  fxDoc('op', '^', 'a ^ b', tt('거듭제곱을 구합니다.'), '2 ^ 10'),
  fxDoc('op', '==', 'a == b', tt('두 값이 같으면 참입니다.'), '1 + 1 == 2', '"a" == "A"'),
  fxDoc('op', '!=', 'a != b', tt('두 값이 다르면 참입니다.'), '3 != 4'),
  fxDoc('op', '>', 'a > b', tt('앞의 값이 크면 참입니다. 글자와 날짜도 비교합니다.'), '5 > 3'),
  fxDoc('op', '>=', 'a >= b', tt('앞의 값이 크거나 같으면 참입니다.'), '3 >= 3'),
  fxDoc('op', '<', 'a < b', tt('앞의 값이 작으면 참입니다.'), '2 < 1'),
  fxDoc('op', '<=', 'a <= b', tt('앞의 값이 작거나 같으면 참입니다.'), '"apple" <= "banana"'),
  fxDoc('op', '? :', tt('조건 ? 참일 때 : 거짓일 때'), tt('조건이 참이면 앞의 값을, 거짓이면 뒤의 값을 냅니다. if()와 같습니다.'), '10 > 5 ? "big" : "small"'),
  fxDoc('op', '[ ]', '[a, b, …]', tt('목록을 만듭니다.'), '[1, 2, 3]', 'length(["a", "b"])'),
  fxDoc('op', '.', tt('값.함수()'), tt('앞의 값을 함수의 첫 인자로 넘깁니다. upper("a")와 "a".upper()는 같습니다.'), '"hello".upper()', '"a-b-c".replaceAll("-", "+")'),
  fxDoc('logic', 'if', tt('if(조건, 참, 거짓)'), tt('조건이 참이면 두 번째 값을, 아니면 세 번째 값을 냅니다.'), 'if(5 > 3, "yes", "no")'),
  fxDoc('logic', 'ifs', tt('ifs(조건1, 값1, …, 그 밖)'), tt('처음으로 참인 조건의 값을 냅니다. 모두 거짓이면 마지막 값을 냅니다.'), 'ifs(1 > 2, "a", 2 > 1, "b", "c")'),
  fxDoc('logic', 'and', 'and(a, b, …) · a and b', tt('모두 참이면 참입니다. && 로도 씁니다.'), 'and(true, 1 > 0)', 'true and false'),
  fxDoc('logic', 'or', 'or(a, b, …) · a or b', tt('하나라도 참이면 참입니다. || 로도 씁니다.'), 'or(false, 2 > 1)', 'false or false'),
  fxDoc('logic', 'not', 'not(a) · !a', tt('참과 거짓을 뒤집습니다.'), 'not(true)', '!(1 > 2)'),
  fxDoc('logic', 'equal', 'equal(a, b)', tt('두 값이 같으면 참입니다. ==와 같습니다.'), 'equal(1 + 1, 2)'),
  fxDoc('logic', 'unequal', 'unequal(a, b)', tt('두 값이 다르면 참입니다. !=와 같습니다.'), 'unequal("a", "b")'),
  fxDoc('logic', 'empty', tt('empty(값)'), tt('값이 비었으면 참입니다. 빈 글자 · 0 · 거짓 · 빈 목록이 빈 값입니다.'), 'empty("")', 'empty("a")'),
  fxDoc('logic', 'true', 'true', tt('참 값입니다.'), 'true'),
  fxDoc('logic', 'false', 'false', tt('거짓 값입니다.'), 'false'),
  fxDoc('logic', 'let', tt('let(이름, 값, 식)'), tt('값에 이름을 붙여 식 안에서 씁니다. 같은 계산을 되풀이하지 않아도 됩니다.'), 'let(x, 2 + 3, x * x)'),
  fxDoc('logic', 'lets', tt('lets(이름1, 값1, …, 식)'), tt('여러 값에 차례로 이름을 붙입니다. 뒤의 값은 앞의 이름을 쓸 수 있습니다.'), 'lets(a, 2, b, a * 3, a + b)'),
  fxDoc('text', 'concat', 'concat(a, b, …)', tt('값을 이어 붙입니다. 목록을 주면 목록을 잇습니다.'), 'concat("to", "day")', 'concat([1, 2], [3])'),
  fxDoc('text', 'join', tt('join(목록, 구분자)'), tt('목록의 항목을 구분자로 이어 글자로 만듭니다.'), 'join(["a", "b", "c"], "-")'),
  fxDoc('text', 'split', tt('split(글자, 구분자)'), tt('글자를 구분자로 나눠 목록으로 만듭니다. 구분자가 비었으면 한 글자씩 나눕니다.'), 'split("a,b,c", ",")'),
  fxDoc('text', 'format', tt('format(값)'), tt('값을 글자로 바꿉니다.'), 'format(42) + "%"'),
  fxDoc('text', 'length', tt('length(글자)'), tt('글자 수를 셉니다. 목록이면 항목 수를 셉니다.'), 'length("hello")', 'length([1, 2, 3])'),
  fxDoc('text', 'contains', tt('contains(글자, 찾을 글자)'), tt('찾을 글자가 들어 있으면 참입니다. 목록이면 같은 항목이 있는지 봅니다.'), 'contains("offidia", "fid")', 'contains(["a", "b"], "b")'),
  fxDoc('text', 'test', tt('test(글자, 정규식)'), tt('정규식에 맞는 부분이 있으면 참입니다.'), 'test("ID-123", "[0-9]+")'),
  fxDoc('text', 'match', tt('match(글자, 정규식)'), tt('정규식에 맞는 부분을 모두 찾아 목록으로 냅니다.'), 'match("a1 b22 c333", "[0-9]+")'),
  fxDoc('text', 'replace', tt('replace(글자, 찾을 것, 바꿀 것)'), tt('처음 맞는 하나를 바꿉니다. 찾을 것은 정규식으로도 씁니다.'), 'replace("a-b-c", "-", "+")'),
  fxDoc('text', 'replaceAll', tt('replaceAll(글자, 찾을 것, 바꿀 것)'), tt('맞는 것을 모두 바꿉니다.'), 'replaceAll("a-b-c", "-", "+")'),
  fxDoc('text', 'lower', tt('lower(글자)'), tt('소문자로 바꿉니다.'), 'lower("Hello")'),
  fxDoc('text', 'upper', tt('upper(글자)'), tt('대문자로 바꿉니다.'), 'upper("Hello")'),
  fxDoc('text', 'trim', tt('trim(글자)'), tt('앞뒤의 빈칸을 지웁니다.'), 'trim("  hi  ")'),
  fxDoc('text', 'startsWith', tt('startsWith(글자, 앞 글자)'), tt('그 글자로 시작하면 참입니다.'), 'startsWith("offidia", "off")'),
  fxDoc('text', 'endsWith', tt('endsWith(글자, 끝 글자)'), tt('그 글자로 끝나면 참입니다.'), 'endsWith("report.pdf", ".pdf")'),
  fxDoc('text', 'repeat', tt('repeat(글자, 횟수)'), tt('글자를 횟수만큼 되풀이합니다.'), 'repeat("ab", 3)'),
  fxDoc('text', 'slice', tt('slice(글자, 시작, 끝)'), tt('시작부터 끝 바로 앞까지 잘라 냅니다(0부터 셉니다). 끝을 빼면 마지막까지 자릅니다. 목록도 자릅니다. substring과 같습니다.'), 'slice("offidia", 0, 3)', 'slice([1, 2, 3, 4], 1)'),
  fxDoc('text', 'toNumber', tt('toNumber(값)'), tt('글자나 참/거짓을 숫자로 바꿉니다.'), 'toNumber("42") + 1', 'toNumber(true)'),
  fxDoc('text', 'style', tt('style(글자, 꾸밈, …)'), tt('글자를 꾸밉니다: "b" 굵게 · "i" 기울임 · "u" 밑줄 · "s" 취소선 · "c" 코드 · 색 이름 · "색_background". 칸에 꾸민 대로 보입니다.'), 'style("Done", "b", "green")'),
  fxDoc('text', 'unstyle', tt('unstyle(글자, 꾸밈, …)'), tt('준 꾸밈만 뺍니다. 꾸밈을 주지 않으면 모두 빼고 글자만 남깁니다.'), 'unstyle(style("Done", "b", "red"), "b")'),
  fxDoc('text', 'link', tt('link(글자, 주소)'), tt('글자에 링크를 겁니다. 칸에서 누르면 그 주소를 엽니다.'), 'link("offidia", "https://github.com/cr545l/offidia")'),
  fxDoc('num', 'round', tt('round(수, 자릿수)'), tt('반올림합니다. 자릿수를 주면 소수점 아래 그 자리까지 남깁니다.'), 'round(2.5)', 'round(3.14159, 2)'),
  fxDoc('num', 'floor', tt('floor(수)'), tt('내림합니다.'), 'floor(3.7)'),
  fxDoc('num', 'ceil', tt('ceil(수)'), tt('올림합니다.'), 'ceil(3.2)'),
  fxDoc('num', 'abs', tt('abs(수)'), tt('절댓값을 구합니다.'), 'abs(-5)'),
  fxDoc('num', 'min', 'min(a, b, …)', tt('가장 작은 수를 고릅니다. 목록도 받습니다.'), 'min(4, 1, 7)', 'min([3, 9])'),
  fxDoc('num', 'max', 'max(a, b, …)', tt('가장 큰 수를 고릅니다. 목록도 받습니다.'), 'max(4, 1, 7)'),
  fxDoc('num', 'sum', 'sum(a, b, …)', tt('모두 더합니다. 목록도 받습니다.'), 'sum(1, 2, 3)', 'sum([10, 20])'),
  fxDoc('num', 'mean', 'mean(a, b, …)', tt('평균을 구합니다. average와 같습니다.'), 'mean(1, 2, 3, 4)'),
  fxDoc('num', 'median', 'median(a, b, …)', tt('크기 순으로 늘어놓았을 때 가운데 값입니다.'), 'median(3, 1, 4, 1, 5)'),
  fxDoc('num', 'sqrt', tt('sqrt(수)'), tt('제곱근을 구합니다.'), 'sqrt(16)'),
  fxDoc('num', 'cbrt', tt('cbrt(수)'), tt('세제곱근을 구합니다.'), 'cbrt(27)'),
  fxDoc('num', 'pow', tt('pow(밑, 지수)'), tt('거듭제곱을 구합니다. ^와 같습니다.'), 'pow(2, 8)'),
  fxDoc('num', 'mod', tt('mod(수, 나눌 수)'), tt('나눈 나머지를 구합니다. %와 같습니다.'), 'mod(10, 3)'),
  fxDoc('num', 'add', 'add(a, b)', tt('두 값을 더합니다. +와 같습니다.'), 'add(2, 3)'),
  fxDoc('num', 'subtract', 'subtract(a, b)', tt('앞의 수에서 뒤의 수를 뺍니다. -와 같습니다.'), 'subtract(10, 4)'),
  fxDoc('num', 'multiply', 'multiply(a, b)', tt('두 수를 곱합니다. *와 같습니다.'), 'multiply(6, 7)'),
  fxDoc('num', 'divide', 'divide(a, b)', tt('앞의 수를 뒤의 수로 나눕니다. /와 같습니다.'), 'divide(7, 2)'),
  fxDoc('num', 'exp', tt('exp(수)'), tt('e의 거듭제곱을 구합니다.'), 'exp(1)'),
  fxDoc('num', 'ln', tt('ln(수)'), tt('자연로그를 구합니다.'), 'ln(e())'),
  fxDoc('num', 'log10', tt('log10(수)'), tt('밑이 10인 로그를 구합니다.'), 'log10(1000)'),
  fxDoc('num', 'log2', tt('log2(수)'), tt('밑이 2인 로그를 구합니다.'), 'log2(8)'),
  fxDoc('num', 'sign', tt('sign(수)'), tt('양수면 1, 음수면 −1, 0이면 0입니다.'), 'sign(-3)'),
  fxDoc('num', 'pi', 'pi()', tt('원주율 π입니다.'), 'round(pi(), 4)'),
  fxDoc('num', 'e', 'e()', tt('자연로그의 밑 e입니다.'), 'round(e(), 4)'),
  fxDoc('date', 'now', 'now()', tt('지금 날짜와 시각입니다.'), 'now()'),
  fxDoc('date', 'today', 'today()', tt('오늘 날짜입니다(시각 없이).'), 'today()'),
  fxDoc('date', 'dateAdd', tt('dateAdd(날짜, 수, "days")'), tt('날짜에 더합니다. 단위: years · quarters · months · weeks · days · hours · minutes'), 'dateAdd(parseDate("2026-01-31"), 1, "months")'),
  fxDoc('date', 'dateSubtract', tt('dateSubtract(날짜, 수, "days")'), tt('날짜에서 뺍니다. 단위는 dateAdd와 같습니다.'), 'dateSubtract(parseDate("2026-03-01"), 1, "days")'),
  fxDoc('date', 'dateBetween', tt('dateBetween(날짜1, 날짜2, "days")'), tt('날짜1 − 날짜2를 단위로 셉니다. 소수는 버립니다.'), 'dateBetween(parseDate("2026-12-25"), parseDate("2026-12-01"), "days")'),
  fxDoc('date', 'formatDate', tt('formatDate(날짜, "YYYY-MM-DD")'), tt('날짜를 글자로 바꿉니다. YYYY 연 · MM 월 · DD 일 · ddd 요일 · HH:mm 시각 · WW 주 번호(ISO) · Q 분기, [ ] 안의 글자는 그대로 둡니다.'), 'formatDate(parseDate("2026-12-17"), "YYYY.MM.DD ddd [W]WW")'),
  fxDoc('date', 'parseDate', tt('parseDate(글자)'), tt('글자를 날짜로 읽습니다. 읽지 못하면 빈 값입니다.'), 'parseDate("2026-12-17")'),
  fxDoc('date', 'dateRange', tt('dateRange(시작, 끝)'), tt('두 날짜로 기간을 만듭니다.'), 'dateRange(parseDate("2026-12-01"), parseDate("2026-12-31"))'),
  fxDoc('date', 'dateStart', tt('dateStart(날짜)'), tt('기간의 시작 날짜입니다. start와 같습니다.'), 'dateStart(parseDate("2026-12-01/2026-12-31"))'),
  fxDoc('date', 'dateEnd', tt('dateEnd(날짜)'), tt('기간의 끝 날짜입니다. 기간이 아니면 그 날짜입니다. end와 같습니다.'), 'dateEnd(parseDate("2026-12-01/2026-12-31"))'),
  fxDoc('date', 'year', tt('year(날짜)'), tt('연도입니다.'), 'year(parseDate("2026-12-17"))'),
  fxDoc('date', 'month', tt('month(날짜)'), tt('월입니다(1~12).'), 'month(parseDate("2026-12-17"))'),
  fxDoc('date', 'date', tt('date(날짜)'), tt('일입니다(1~31).'), 'date(parseDate("2026-12-17"))'),
  fxDoc('date', 'day', tt('day(날짜)'), tt('요일 번호입니다(0 일요일 ~ 6 토요일).'), 'day(parseDate("2026-12-17"))'),
  fxDoc('date', 'week', tt('week(날짜)'), tt('ISO 주 번호입니다(1~53, 월요일에 시작).'), 'week(parseDate("2026-12-17"))'),
  fxDoc('date', 'hour', tt('hour(날짜)'), tt('시입니다(0~23).'), 'hour(now())'),
  fxDoc('date', 'minute', tt('minute(날짜)'), tt('분입니다(0~59).'), 'minute(now())'),
  fxDoc('date', 'timestamp', tt('timestamp(날짜)'), tt('1970년 1월 1일 0시(UTC)부터 지난 밀리초입니다.'), 'timestamp(now())'),
  fxDoc('date', 'fromTimestamp', tt('fromTimestamp(밀리초)'), tt('밀리초를 날짜로 바꿉니다.'), 'fromTimestamp(0)'),
  fxDoc('list', 'first', tt('first(목록)'), tt('첫 항목입니다.'), 'first([3, 1, 2])'),
  fxDoc('list', 'last', tt('last(목록)'), tt('마지막 항목입니다.'), 'last([3, 1, 2])'),
  fxDoc('list', 'at', tt('at(목록, 순서)'), tt('순서 번째 항목입니다(0부터 셉니다).'), 'at(["a", "b", "c"], 1)'),
  fxDoc('list', 'unique', tt('unique(목록)'), tt('같은 항목은 하나만 남깁니다.'), 'unique([1, 1, 2, 3, 3])'),
  fxDoc('list', 'map', tt('map(목록, 식)'), tt('항목마다 식을 계산한 목록입니다. 식 안에서 current가 그 항목입니다.'), 'map([1, 2, 3], current * 10)'),
  fxDoc('list', 'filter', tt('filter(목록, 조건)'), tt('조건이 참인 항목만 남깁니다(current가 그 항목).'), 'filter([1, 2, 3, 4], current % 2 == 0)'),
  fxDoc('list', 'find', tt('find(목록, 조건)'), tt('조건이 참인 첫 항목입니다. 없으면 빈 값입니다.'), 'find(["a", "bb", "ccc"], length(current) > 1)'),
  fxDoc('list', 'findIndex', tt('findIndex(목록, 조건)'), tt('조건이 참인 첫 항목의 자리입니다(0부터 셉니다). 없으면 -1입니다.'), 'findIndex(["a", "bb", "ccc"], length(current) > 1)'),
  fxDoc('list', 'some', tt('some(목록, 조건)'), tt('조건이 참인 항목이 하나라도 있으면 참입니다.'), 'some([1, 5, 9], current > 8)'),
  fxDoc('list', 'every', tt('every(목록, 조건)'), tt('모든 항목이 조건에 맞으면 참입니다.'), 'every([1, 5, 9], current > 0)'),
  fxDoc('list', 'sort', tt('sort(목록, 기준)'), tt('작은 것부터 늘어놓습니다. 기준 식을 주면 그 값으로 늘어놓습니다(current가 그 항목).'), 'sort([3, 1, 2])', 'sort(["bb", "a", "ccc"], length(current))'),
  fxDoc('list', 'reverse', tt('reverse(목록)'), tt('항목의 순서를 뒤집습니다.'), 'reverse([1, 2, 3])'),
  fxDoc('list', 'flat', tt('flat(목록)'), tt('목록 안의 목록을 펼칩니다.'), 'flat([[1, 2], [3]])'),
  fxDoc('list', 'includes', tt('includes(목록, 값)'), tt('값이 들어 있으면 참입니다. contains와 같습니다.'), 'includes([1, 2, 3], 2)'),
  fxDoc('list', 'current', 'current', tt('map · filter 같은 목록 함수의 식 안에서 지금 보는 항목입니다. 관계형의 항목은 페이지라서 current.prop("이름")으로 그 행의 속성을 읽습니다.'), 'map(["a", "b"], upper(current))'),
  fxDoc('list', 'index', 'index', tt('map · filter 같은 목록 함수의 식 안에서 지금 보는 항목의 자리입니다(0부터 셉니다).'), 'map(["a", "b"], index)'),
  fxDoc('etc', 'prop', tt('prop("이름")'), tt('이 행의 속성 값입니다. 목록의 “속성”에서 누르면 바로 넣어집니다.')),
  fxDoc('etc', 'id', tt('id() · id(페이지)'), tt('이 행의 고유 ID입니다. 페이지(관계형 행)를 주면 그 페이지의 ID입니다.'), 'id()'),
  fxDoc('etc', 'name', tt('name(사람)'), tt('사람의 이름입니다. 사람 목록이면 이름 목록입니다.')),
  fxDoc('etc', 'email', tt('email(사람)'), tt('사람의 이메일입니다. 사람 목록이면 이메일 목록입니다.')),
]
/** 속성 이름 → 식에 넣는 꼴 prop("이름") */
const fxPropRef = (name) => `prop("${str(name).replace(/(["\\])/g, '\\$1')}")`
/** 수식 편집 창에 보이는 값: 글자는 따옴표로, 목록은 [ ]로, 참/거짓은 true · false */
function fxShow(v) {
  if (v == null) return tt('(빈 값)')
  if (typeof v === 'string') return `"${v}"`
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (Array.isArray(v)) return '[' + v.map(fxShow).join(', ') + ']'
  if (typeof v === 'number' && !Number.isFinite(v)) return tt('(빈 값)')
  return fxStr(v)
}
const FX_CAT_ICON = { op: 'plus', logic: 'square-check', text: 'type', num: 'hash', date: 'calendar', list: 'list', etc: 'braces' }
const FX_CAT_ORDER = ['prop', 'op', 'logic', 'text', 'num', 'date', 'list', 'etc', 'plugin']
const fxCatLabel = (cat) => ({ prop: tt('속성'), op: tt('연산자'), logic: tt('일반'), text: tt('글자'), num: tt('숫자'), date: tt('날짜'), list: tt('목록'), etc: tt('기타'), plugin: tt('플러그인') })[cat]
/** 연산자를 누르면 넣는 글: [글, 커서를 끝에서 앞으로 옮길 만큼]. 없으면 앞뒤에 빈칸을 둔 기호. */
const FX_OP_INS = { '? :': [' ?  : ', 3], '[ ]': ['[]', 1], '.': ['.', 0] }
const FX_WORD_OPS = new Set(['and', 'or', 'not', 'true', 'false'])
/** fxEval이 직접 다루는 함수(FX 표에 없다): 인자를 골라 계산하거나 이름 · current를 묶는다. 엔진에 더하면 여기에도(테스트가 알린다) */
const FX_SPECIAL = ['if', 'ifs', 'and', 'or', 'not', 'let', 'lets', 'map', 'filter', 'find', 'findindex', 'some', 'every', 'sort']

/** 식을 조각으로 나눈다(틀린 식도 끝까지): { t: 'ws'|'cm'|'num'|'str'|'id'|'op'|'bad', a, b, v } */
function fxScan(src) {
  const out = [], n = src.length
  let i = 0
  while (i < n) {
    const c = src[i]
    if (/\s/.test(c)) { let j = i + 1; while (j < n && /\s/.test(src[j])) j++; out.push({ t: 'ws', a: i, b: j }); i = j; continue }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2), b = e < 0 ? n : e + 2; out.push({ t: 'cm', a: i, b }); i = b; continue } // /* 주석 */
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      const m = /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i))
      out.push({ t: 'num', a: i, b: i + m[0].length }); i += m[0].length; continue
    }
    if (c === '"' || c === "'" || c === '“' || c === '”') {
      const close = c === '“' ? '”' : c
      let j = i + 1, v = ''
      while (j < n && src[j] !== close) {
        if (src[j] === '\\' && j + 1 < n) { const e = src[j + 1]; v += e === 'n' ? '\n' : e === 't' ? '\t' : e; j += 2 } else v += src[j++]
      }
      const b = Math.min(n, j + 1)
      out.push({ t: 'str', a: i, b, v, open: j >= n }); i = b; continue
    }
    if (/[\p{L}_$]/u.test(c)) {
      const m = /^[\p{L}_$][\p{L}\p{N}_$]*/u.exec(src.slice(i))
      out.push({ t: 'id', a: i, b: i + m[0].length, v: m[0] }); i += m[0].length; continue
    }
    const two = src.slice(i, i + 2)
    if (['==', '!=', '>=', '<=', '&&', '||'].includes(two)) { out.push({ t: 'op', a: i, b: i + 2, v: two }); i += 2; continue }
    out.push({ t: '+-*/%^<>!(),.?:[]'.includes(c) ? 'op' : 'bad', a: i, b: i + 1, v: c }); i++
  }
  return out
}
const fxFnKnown = (low) => low in FX || FX_SPECIAL.includes(low)
/** 식 → 색을 입힌 노드들. names: 속성 이름들, bad: 문법 오류 자리(없으면 -1). 모르는 함수 · 속성은 물결 밑줄
 *  (caret에서 끝나는 낱말은 아직 쓰는 중이라 긋지 않는다). */
function fxPaint(src, names, bad = -1, caret = -1) {
  const toks = fxScan(src), out = []
  const solid = toks.filter((t) => t.t !== 'ws' && t.t !== 'cm')
  solid.forEach((t, k) => { t.prev = solid[k - 1]; t.prev2 = solid[k - 2]; t.next = solid[k + 1] })
  const isOp = (t, v) => !!t && t.t === 'op' && t.v === v
  // let(이름, …) · lets(이름1, 값1, 이름2, …)의 이름과 목록 함수의 current는 변수다(쓰는 중인 식도 괄호를 세어 찾는다)
  const vars = new Set(['current', 'index']), stack = []
  for (const t of solid) {
    const top = stack[stack.length - 1]
    if (t.t === 'id' && top && top.i % 2 === 0 && (top.fn === 'let' ? top.i === 0 : top.fn === 'lets') && !isOp(t.next, '(')) vars.add(t.v)
    if (isOp(t, '(') || isOp(t, '[')) stack.push({ fn: isOp(t, '(') && t.prev && t.prev.t === 'id' ? t.prev.v.toLowerCase() : '', i: 0 })
    else if (isOp(t, ')') || isOp(t, ']')) stack.pop()
    else if (isOp(t, ',') && top) top.i++
  }
  for (const t of toks) {
    const text = src.slice(t.a, t.b), typing = t.b === caret
    let cls = ''
    if (t.t === 'num') cls = 'tk-number'
    else if (t.t === 'cm') cls = 'tk-comment'
    else if (t.t === 'str') {
      const inProp = isOp(t.prev, '(') && t.prev2 && t.prev2.t === 'id' && t.prev2.v.toLowerCase() === 'prop'
      cls = inProp ? 'tk-property fx-pr' + (names.has(t.v) || typing ? '' : ' fx-bad') : 'tk-string'
      if (t.open) cls += ' fx-bad'
    } else if (t.t === 'id') {
      const low = t.v.toLowerCase(), call = isOp(t.next, '(') || isOp(t.prev, '.')
      if (call) cls = 'tk-function' + (fxFnKnown(low) ? '' : ' fx-bad')
      else if (FX_WORD_OPS.has(low)) cls = 'tk-keyword'
      else if (vars.has(t.v)) cls = 'tk-variable'
      else if (names.has(t.v)) cls = 'tk-property'
      else if (low in FX && FX[low].length === 0) cls = 'tk-function'
      else cls = typing ? 'fx-id' : 'fx-bad'
    } else if (t.t === 'op') cls = '()[],'.includes(t.v) ? 'fx-pn' : 'fx-op'
    else if (t.t === 'bad') cls = 'fx-bad'
    if (bad >= t.a && bad < t.b && t.t !== 'ws' && t.t !== 'cm' && !cls.includes('fx-bad')) cls += ' fx-bad'
    out.push(cls ? h('span', { class: cls }, text) : document.createTextNode(text))
  }
  if (bad >= src.length && src.trim()) out.push(h('span', { class: 'fx-bad fx-eof' }, '\u00a0')) // "식이 끝나지 않았습니다": 끝에 밑줄
  if (src.endsWith('\n')) out.push(document.createTextNode(' ')) // 마지막 빈 줄도 높이를 갖게
  return out
}
/** 커서 앞에서 쓰고 있는 낱말 → { word, from }. 글자(따옴표) · 주석 안이면 word가 비었다. */
function fxWordAt(src, pos) {
  let quote = null
  for (let i = 0; i < pos; i++) {
    const c = src[i]
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null }
    else if (c === '"' || c === "'" || c === '”') quote = c
    else if (c === '“') quote = '”'
    else if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); if (e < 0 || e + 2 > pos) return { word: '', from: pos }; i = e + 1 }
  }
  if (quote) return { word: '', from: pos }
  const m = /[\p{L}_$][\p{L}\p{N}_$]*$/u.exec(src.slice(0, pos))
  if (!m || /[0-9]/.test(src[m.index - 1] || '')) return { word: '', from: pos } // 2e5 같은 수의 일부
  return { word: m[0], from: m.index }
}
/** 커서가 든 가장 안쪽 함수 괄호의 함수 이름(소문자). 없으면 '' */
function fxCallAt(src, pos) {
  const stack = []
  let prev = null
  for (const t of fxScan(src)) {
    if (t.a >= pos) break
    if (t.t === 'ws' || t.t === 'cm') continue
    if (t.t === 'op' && (t.v === '(' || t.v === '[')) stack.push(t.v === '(' && prev && prev.t === 'id' ? prev.v.toLowerCase() : '')
    else if (t.t === 'op' && (t.v === ')' || t.v === ']')) { if (t.b <= pos) stack.pop() }
    prev = t
  }
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i]) return stack[i]
  return ''
}

/** 식이 그 이름의 속성을 부르는가: prop("이름") · 맨이름(편집 중인 수식이 자기 자신을 부르면 순환이다) */
function fxRefersTo(n, name) {
  if (!Array.isArray(n)) return false
  if (n[0] === 'name') return n[1] === name
  if (n[0] === 'call' && n[1].toLowerCase() === 'prop' && n[2].length === 1 && n[2][0][0] === 'lit' && fxStr(n[2][0][1]) === name) return true
  return n.some((x) => Array.isArray(x) && (typeof x[0] === 'string' ? fxRefersTo(x, name) : x.some((y) => fxRefersTo(y, name))))
}

/** 수식 속성의 식 편집 창. 열었으면 창 엘리먼트, 못 열면 null. */
function openFormulaEditor(dbId, propId) {
  const dbp0 = dbPageOf(dbId), p0 = dbp0 && propById(dbp0, propId)
  if (!p0 || p0.type !== 'formula' || S.mode !== 'edit' || $('.modal-back')) return null
  closeMenu(); closePop(); hideFmt()
  const D = () => dbPageOf(dbId), P = () => { const d = D(); return d && propById(d, propId) }
  const rows = () => { const d = D(); return d ? dbRows(d) : [] }
  let rowId = (rows()[0] || {}).id || ''
  // q: 찾기 칸 글 · word: 커서 앞 낱말(목록을 좁힌다) · mode: 'all' | 'word' | 'search' · act: 목록에서 고른 것 · docItem: 설명에 보이는 것
  // live: 열고 나서 쓰거나 커서를 옮겼는가(열자마자 끝 낱말로 좁히지 않게)
  let q = '', word = null, dismissed = '', mode = 'all', shown = [], act = null, docItem = null, lastCall = '', lastFilter = '', live = false
  const docs = [...FX_DOCS, ...plgFxDocs()].map((d) => ({ ...d, key: d.cat + ':' + d.name })) // 플러그인의 수식 함수도(plugins-ui.js)
  const items = () => {
    const d = D()
    const props = d ? d.db.props.filter((x) => x.id !== propId && x.type !== 'button').map((x) => ({
      cat: 'prop', name: x.name, prop: x, key: 'prop:' + x.id, sig: fxPropRef(x.name),
      desc: tt('{type} 속성 “{name}”의 값입니다.', { type: DB_TYPES[x.type].label, name: x.name }), ex: [fxPropRef(x.name)] })) : []
    return [...props, ...docs]
  }
  const names = () => new Set((D() || { db: { props: [] } }).db.props.map((x) => x.name))
  const previewRow = () => { const r = rowId && pageById(rowId); return r && r.parent === dbId && !r.tpl ? r : null }
  const isLit = (it) => it.name === 'true' || it.name === 'false' || it.name === 'current' || it.name === 'index'
  const label = (it) => (it.cat === 'prop' || it.cat === 'op' || isLit(it) ? it.name : it.name + '()')

  // ---- 위: 식 · 미리 보기
  const ta = h('textarea', { class: 'fx-ta', rows: '1', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', wrap: 'soft',
    placeholder: tt('예: prop("가격") * prop("수량")'), 'aria-label': tt('수식') })
  ta.value = str(p0.expr)
  const hl = h('pre', { class: 'fx-hl', 'aria-hidden': 'true' })
  const code = h('div', { class: 'fx-code' }, hl, ta)
  const out = h('div', { class: 'fxm-out', 'aria-live': 'polite' })
  const kind = h('span', { class: 'fxm-kind' })
  const rowSel = h('select', { class: 'fxm-row', 'aria-label': tt('미리 볼 행'), onchange: () => { rowId = rowSel.value; evaluate(); paintDoc() } })
  const fillRows = () => {
    const rs = rows().slice(0, 500)
    rowSel.replaceChildren(...rs.map((r) => h('option', { value: r.id }, r.title || tt('제목 없음'))))
    rowSel.value = rowId
    rowSel.disabled = !rs.length
  }
  const evaluate = () => {
    const d = D(), self = P()
    if (!d) return
    const src = ta.value, row = previewRow()
    let r = src.trim() ? formulaCheck(d, src, row) : null
    if (r && !r.error && self && fxRefersTo(fxCompile(src).ast, self.name)) r = { error: tt('순환 참조: “{name}”이 자기 자신을 다시 참조합니다', { name: self.name }) }
    out.className = 'fxm-out' + (r && r.error ? ' err' : !r || !row ? ' faint' : '')
    kind.textContent = ''
    if (!r) out.textContent = tt('다른 속성으로 계산하는 식을 쓰세요')
    else if (r.error) out.textContent = '⚠ ' + r.error
    else if (!row) out.textContent = tt('행이 없어 미리 볼 수 없습니다')
    else {
      const v = r.value
      out.textContent = '= ' + fxShow(v)
      const k = v == null || v === '' ? '' : v instanceof Date ? 'date' : typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'checkbox' : Array.isArray(v) ? 'list' : 'text'
      kind.textContent = k === 'list' ? tt('목록') : k ? DB_TYPES[k].label : ''
    }
  }

  // ---- 아래: 목록 · 설명
  const search = h('input', { type: 'search', class: 'fxm-q', placeholder: tt('함수 찾기'), 'aria-label': tt('함수 찾기'), spellcheck: 'false' })
  const list = h('div', { class: 'fxm-list', role: 'listbox', 'aria-label': tt('식에 넣을 수 있는 것') })
  const doc = h('div', { class: 'fxm-doc' })
  /** 낱말이 이름과 맞는 정도: 2 앞이 같음, 1 들어 있음, 0 아님. 찾기 칸은 설명도 본다. */
  const score = (it, s, deep) => {
    const n = it.name.toLowerCase()
    if (n.startsWith(s)) return 3
    if (n.includes(s)) return 2
    return deep && (it.desc.toLowerCase().includes(s) || it.sig.toLowerCase().includes(s) || fxCatLabel(it.cat).toLowerCase() === s) ? 1 : 0
  }
  const paintList = () => {
    const all = items(), s = (q || (word ? word.word : '')).toLowerCase()
    const hits = []
    let best = null, bestScore = 0
    if (s) for (const it of all) {
      if (!q && it.cat === 'op') continue
      const sc = score(it, s, !!q)
      if (!sc) continue
      hits.push(it)
      if (sc > bestScore) { best = it; bestScore = sc }
    }
    mode = q ? 'search' : hits.length ? 'word' : 'all'
    shown = FX_CAT_ORDER.flatMap((c) => (mode === 'all' ? all : hits).filter((it) => it.cat === c))
    const kept = act && shown.find((it) => it.key === act.key)
    // 낱말이 바뀌면 가장 잘 맞는 것으로. 좁히지 않을 때는 찾기 칸에서 ↑↓로 고른 것만 남긴다
    act = mode === 'all' ? (document.activeElement === search && kept) || null : s === lastFilter && kept ? kept : best
    lastFilter = mode === 'all' ? '' : s
    if (mode !== 'all' && act) docItem = act
    list.replaceChildren()
    let cat = null
    for (const it of shown) {
      if (it.cat !== cat) { cat = it.cat; list.append(h('div', { class: 'fxm-cat' }, fxCatLabel(cat))) }
      const on = act && act.key === it.key
      list.append(h('button', { type: 'button', class: 'fxm-it' + (on ? ' on' : ''), role: 'option', 'aria-selected': String(!!on), tabindex: '-1', dataset: { key: it.key },
        title: it.cat === 'prop' ? it.name : it.sig,
        onmousedown: (e) => e.preventDefault(), onclick: () => insertItem(it), onmouseenter: () => { if (docItem !== it) { docItem = it; paintDoc() } } },
      h('span', { class: 'ic' }, it.cat === 'prop' ? typeIcon(it.prop.type) : svgIcon(FX_CAT_ICON[it.cat])), h('span', { class: 'nm' }, label(it))))
    }
    if (!shown.length) list.append(h('div', { class: 'fxm-none' }, tt('맞는 것이 없습니다')))
    const on = list.querySelector('.fxm-it.on')
    if (on) on.scrollIntoView({ block: 'nearest' })
    else if (mode !== 'all') list.scrollTop = 0
  }
  const example = (src, row) => {
    let res, err = false
    try {
      const f = fxCompile(src)
      if (f.err) throw new FxError(f.err)
      res = fxShow(fxEval(f.ast, { row: row || { id: '', title: '', props: {} }, dbp: D() }))
    } catch (e) { err = true; res = e instanceof FxError ? e.message : tt('계산할 수 없습니다') }
    return h('div', { class: 'fxm-ex' },
      h('div', { class: 'src' }, h('code', null, ...fxPaint(src, names())),
        h('button', { type: 'button', class: 'fxm-put', title: tt('식에 넣기'), 'aria-label': tt('식에 넣기'), onmousedown: (e) => e.preventDefault(), onclick: () => insertText(src) }, svgIcon('plus'))),
      h('div', { class: 'res' + (err ? ' err' : '') }, (err ? '⚠ ' : '= ') + res))
  }
  const paintDoc = () => {
    const it = docItem
    if (!it) {
      doc.replaceChildren(h('div', { class: 'fxm-intro' },
        h('p', null, tt('왼쪽 목록에서 속성 · 연산자 · 함수를 누르면 식에 넣습니다. 항목에 마우스를 올리면 설명과 예시가 여기에 보입니다.')),
        h('p', null, tt('식을 쓰는 동안 목록이 좁혀집니다. ↑ ↓로 고르고 Tab이나 Enter로 넣습니다.')),
        h('p', null, tt('여러 줄로 써도 됩니다. Ctrl+Enter나 [완료]를 누르면 저장합니다.'))))
      return
    }
    const row = previewRow()
    doc.replaceChildren(
      h('div', { class: 'fxm-dh' }, h('span', { class: 'ic' }, it.cat === 'prop' ? typeIcon(it.prop.type) : svgIcon(FX_CAT_ICON[it.cat])), h('code', { class: 'fxm-sig' }, it.sig)),
      h('p', { class: 'fxm-desc' }, it.desc),
      it.ex.length ? h('div', { class: 'fxm-sec' }, it.cat === 'prop' ? tt('미리 볼 행의 값') : tt('예시')) : null,
      ...it.ex.map((x) => example(x, row)))
  }

  // ---- 넣기
  /** 고른 자리를 text로 바꾼다(입력칸의 되돌리기 기록에 남게). back: 커서를 끝에서 앞으로 옮길 만큼 */
  const replaceRange = (a, b, text, back = 0) => {
    ta.focus()
    ta.setSelectionRange(a, b)
    let done = false
    try { done = document.execCommand('insertText', false, text) } catch {}
    if (!done || ta.value.slice(a, a + text.length) !== text) { ta.setRangeText(text, a, b, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true })) }
    const at = a + text.length - back
    ta.setSelectionRange(at, at)
    refresh()
  }
  const insertText = (text) => { const a = ta.selectionStart, b = ta.selectionEnd; replaceRange(a, b, text) }
  const insertItem = (it) => {
    if (!it) return
    let a = ta.selectionStart, b = ta.selectionEnd
    if (mode === 'word' && word && a === b) a = word.from // 쓰던 낱말을 바꾼다
    const before = ta.value[a - 1], after = ta.value[b]
    let text, back = 0
    if (it.cat === 'prop') text = fxPropRef(it.name)
    else if (it.cat === 'op') {
      [text, back] = FX_OP_INS[it.name] || [' ' + it.name + ' ', 0]
      if (text.startsWith(' ') && (a === 0 || /\s/.test(before || ''))) text = text.slice(1)
      if (text.endsWith(' ') && back === 0 && /\s/.test(after || '')) text = text.slice(0, -1)
    } else if (isLit(it)) text = it.name
    else if (after === '(') text = it.name
    else { text = it.name + '()'; back = it.sig === it.name + '()' ? 0 : 1 }
    dismissed = ''
    q = ''
    search.value = ''
    replaceRange(a, b, text, back)
  }

  // ---- 상태 다시 그리기
  const refreshCaret = () => {
    const pos = ta.selectionStart, f = fxCompile(ta.value)
    hl.replaceChildren(...fxPaint(ta.value, names(), f.err && f.at != null ? f.at : -1, document.activeElement === ta ? ta.selectionEnd : -1))
    const wd = live && document.activeElement === ta && pos === ta.selectionEnd ? fxWordAt(ta.value, pos) : null
    word = wd && wd.word && wd.from + ':' + wd.word !== dismissed ? wd : null
    const call = fxCallAt(ta.value, pos)
    paintList()
    if (mode === 'all' && call !== lastCall) { const it = call && docs.find((d) => d.name.toLowerCase() === call && d.cat !== 'op' && !isLit(d)); if (it) docItem = it }
    lastCall = call
    paintDoc()
  }
  const refresh = () => { evaluate(); refreshCaret() }
  const move = (d) => {
    if (!shown.length) return
    const i = act ? shown.findIndex((it) => it.key === act.key) : -1
    act = shown[(i + d + shown.length) % shown.length]
    docItem = act
    for (const el of list.querySelectorAll('.fxm-it')) { const on = el.dataset.key === act.key; el.classList.toggle('on', on); el.setAttribute('aria-selected', String(on)); if (on) el.scrollIntoView({ block: 'nearest' }) }
    paintDoc()
  }
  ta.addEventListener('input', () => { live = true; refresh() })
  ta.addEventListener('click', () => { live = true; refreshCaret() })
  ta.addEventListener('focus', refreshCaret)
  ta.addEventListener('blur', refreshCaret)
  ta.addEventListener('keyup', (e) => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key) && !(mode === 'word' && (e.key === 'ArrowUp' || e.key === 'ArrowDown'))) { live = true; refreshCaret() } })
  ta.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); done(); return }
    if (mode !== 'word' || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1) }
    // and · or · not · true · false를 다 쓴 뒤의 Enter는 줄바꿈이다(낱말 그대로 쓰는 연산자)
    else if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && !FX_WORD_OPS.has(word.word.toLowerCase()))) { e.preventDefault(); insertItem(act) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismissed = word.from + ':' + word.word; refreshCaret() }
  })
  search.addEventListener('input', () => { q = search.value.trim(); act = null; paintList(); paintDoc() })
  search.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1) }
    else if (e.key === 'Enter') { e.preventDefault(); if (act) insertItem(act) }
    else if (e.key === 'Escape' && search.value) { e.preventDefault(); e.stopPropagation(); search.value = ''; q = ''; paintList(); paintDoc() }
  })

  // ---- 닫기
  const close = () => back.remove()
  const done = () => {
    close()
    const x = P()
    if (x && x.type === 'formula' && ta.value !== str(x.expr)) commit(() => { const y = P(); if (y) { y.expr = ta.value; fixViewsOf(D()) } })
  }
  const box = h('div', { class: 'modal fxm', role: 'dialog', 'aria-modal': 'true', 'aria-label': tt('수식 편집 — {name}', { name: p0.name }) },
    h('div', { class: 'fxm-hd' },
      h('span', { class: 'fxm-ti' }, svgIcon('sigma')),
      h('h2', null, tt('수식 편집 — {name}', { name: p0.name })),
      h('button', { type: 'button', class: 'fxm-x', title: tt('닫기'), 'aria-label': tt('닫기'), onclick: done }, svgIcon('x'))),
    h('div', { class: 'fxm-top' }, code,
      h('div', { class: 'fxm-pv' }, h('span', { class: 'lb' }, tt('미리 볼 행')), rowSel, h('span', { style: 'flex:1' }), kind),
      out),
    h('div', { class: 'fxm-body' },
      h('div', { class: 'fxm-side' }, search, list),
      doc),
    h('div', { class: 'acts' },
      h('button', { type: 'button', class: 'fxm-cancel', onclick: close }, tt('취소')),
      h('button', { type: 'button', class: 'primary fxm-done', onclick: done, title: 'Ctrl+Enter' }, tt('완료'))))
  const back = h('div', { class: 'modal-back fxm-back', onmousedown: (e) => { if (e.target === back) done() },
    onkeydown: (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing) { e.preventDefault(); e.stopPropagation(); done() } } }, box)
  fillRows()
  document.body.append(back)
  ta.focus()
  ta.setSelectionRange(ta.value.length, ta.value.length)
  refresh()
  return box
}
