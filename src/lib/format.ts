export function countLabel(count:number, forms:readonly [string,string,string]):string {
  const n=Math.abs(count)%100;
  const last=n%10;
  return `${count} ${forms[n>=11&&n<=14?2:last===1?0:last>=2&&last<=4?1:2]}`;
}
export const lessonsLabel=(count:number)=>countLabel(count,['урок','урока','уроков']);
export const coursesLabel=(count:number)=>countLabel(count,['дисциплина','дисциплины','дисциплин']);
