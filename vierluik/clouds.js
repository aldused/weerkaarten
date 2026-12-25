export const cloudColors={high:[83,171,228],middle:[244,203,43],low:[209,43,62]};
export function cloudColor(high,middle,low){
 if(![high,middle,low].every(Number.isFinite))return null;
 // Mix in proportion to each layer's actual cover, rather than painting the
 // low layer over the other two. Thus a closed low deck doesn't erase cirrus.
 const h=Math.max(0,Math.min(100,high)),m=Math.max(0,Math.min(100,middle)),l=Math.max(0,Math.min(100,low)),sum=h+m+l;
 const base=[242,247,250],H=cloudColors.high,M=cloudColors.middle,L=cloudColors.low;
 if(sum===0)return base;
 const strength=Math.max(h,m,l)*.009;
 return base.map((v,i)=>Math.round(v*(1-strength)+strength*(h*H[i]+m*M[i]+l*L[i])/sum));
}

// Additive RGB from the original four-panel viewer. Inputs are cloud cover in %.
export function cloudRgbColor(high, middle, low) {
  if (!Number.isFinite(high) || !Number.isFinite(middle) || !Number.isFinite(low)) return null;
  return [low, middle, high].map(cover =>
    Math.round(255 * Math.pow(Math.max(0, Math.min(1, cover / 100)), .85))
  );
}

export const cloudRgbLegend = [
  ['Helder', 0, 0, 0], ['Laag', 0, 0, 100], ['Midden', 0, 100, 0], ['Hoog', 100, 0, 0],
  ['Laag + midden', 0, 100, 100], ['Midden + hoog', 100, 100, 0],
  ['Laag + hoog', 100, 0, 100], ['Alle lagen', 100, 100, 100]
].map(([label, ...covers]) => [label, 'rgb(' + cloudRgbColor(...covers).join(',') + ')']);
