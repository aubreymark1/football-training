export const sideName = {left:'左侧',right:'右侧'};
export const sideCount = (row,side) => row.sides?.filter(value=>value===side).length || 0;

export function setPosition(row,set) {
  const side=row.sides?.[set-1];
  return side ? row.sides.slice(0,set).filter(value=>value===side).length : set;
}
export function setLabel(row,set) {
  const side=row.sides?.[set-1];
  return (side ? sideName[side]+' ' : '') + '第 '+setPosition(row,set)+' 组';
}
export function partnerSet(row,set) {
  const side=row.sides?.[set-1];
  if (!side) return null;
  const other=side==='left'?'right':'left', position=setPosition(row,set);
  let seen=0;
  const index=row.sides.findIndex(value=>value===other && ++seen===position);
  return index<0?null:index+1;
}
export function sideSummary(row) {
  if (!row.sides) return row.sets+' 组';
  const left=sideCount(row,'left'), right=row.sets-left;
  return left===right ? '每侧 '+left+' 组' : '左 '+left+' 组 · 右 '+right+' 组';
}
export function allocateSides(row,left,right) {
  if (![left,right].every(n=>Number.isInteger(n) && n>=0 && n<=50) || left+right<1) return false;
  const sides=[], overrides={};
  for(let i=1;i<=Math.max(left,right);i++) {
    if(i<=left)sides.push('left');
    if(i<=right)sides.push('right');
  }
  // Keep a side's own prescriptions when changing the other side's group count.
  const bySide={left:[],right:[]};
  row.sides?.forEach((side,i)=>bySide[side].push(row.per_set?.[i+1]));
  sides.forEach((side,i)=>{
    const fields=row.sides ? bySide[side].shift() : row.per_set?.[i+1];
    if (fields) overrides[i+1]=fields;
  });
  row.sets=sides.length;row.sides=sides;
  if(Object.keys(overrides).length)row.per_set=overrides;else delete row.per_set;
  return true;
}
