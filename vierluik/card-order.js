export function normalizeCardOrder(value,count=4){
 const fallback=Array.from({length:count},(_,i)=>i);
 if(!Array.isArray(value)||value.length!==count||new Set(value).size!==count||value.some(i=>!Number.isInteger(i)||i<0||i>=count))return fallback;
 return [...value];
}
export function moveCard(order,card,target,count=order.length){
 const next=[...order],from=next.indexOf(card);
 if(from<0||!Number.isInteger(target)||target<0||target>=count||from===target)return next;
 next.splice(from,1);next.splice(target,0,card);
 return next;
}
