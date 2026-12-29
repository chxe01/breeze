// Only parse a complete two-operand expression. Never evaluate user code.
const number = '(-?(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:[.][0-9]+)?)';
const binary = new RegExp("^" + number + "(더하기|빼기|곱하기|나누기|[+×*/÷x−-])" + number + "$");
const percent = new RegExp("^" + number + "(원)?의" + number + "(?:%|퍼센트|프로)$");
const format = n => Number(n.toPrecision(14)).toLocaleString("ko-KR", {maximumSignificantDigits:14});
const operations = {
  "+": (a,b) => a+b, "-": (a,b) => a-b, "×": (a,b) => a*b, "÷": (a,b) => a/b
};
const symbols = {더하기:"+",빼기:"-", "−":"-",곱하기:"×","*":"×",x:"×",나누기:"÷","/":"÷"};

export function calculate(question) {
  const text = question.toLowerCase().replace(/\s/g, "").replace(/^(?:브리즈야?|계산해줘)/,"")
    .replace(/[?.!]+$/,"").replace(/(?:은|는|이|가)?(?:얼마(?:야|예요|인가요)?|뭐야|계산해(?:줘|주세요)|=)?$/,"");
  const pct = text.match(percent);
  const parts = pct || text.match(binary);
  if (!parts) return null;
  const a = Number(parts[1].replaceAll(",", "")), b = Number(parts[3].replaceAll(",", ""));
  const op = symbols[parts[2]] || parts[2];
  if (!pct && op === "÷" && b === 0) return {answer:"0으로 나눌 수 없어요."};
  const value = pct ? a*b/100 : operations[op](a,b);
  if (![a,b,value].every(n => Number.isFinite(n) && Math.abs(n) < 1e14)) {
    return {answer:"숫자가 계산 범위를 벗어났어요."};
  }
  const unit = pct?.[2] || "";
  const expression = pct ? format(a) + unit + "의 " + format(b) + "%" : [format(a),op,format(b)].join(" ");
  const result = format(value) + unit;
  return {answer:"계산 결과는 " + result + "입니다.", live:{kind:"math",expression,result}};
}
