// This standalone function runs inside the isolated comparison page. Typed
// arrays are also accepted in unit tests; no browser globals are needed there.
export async function comparePixelPayload({a,b,width,height,policy}){
 const browser=typeof a==='string'&&typeof b==='string';
 const decode=async s=>{const img=new Image();img.src='data:image/png;base64,'+s;await img.decode();if(img.width!==width||img.height!==height)throw Error('Screenshot dimensions mismatch');const c=document.createElement('canvas');c.width=width;c.height=height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);return ctx.getImageData(0,0,width,height).data};
 const [x,y]=browser?await Promise.all([decode(a),decode(b)]):[a,b];
 if(x.length!==width*height*4||y.length!==x.length)throw Error('Screenshot dimensions mismatch');
 const equal=i=>x[i]===y[i]&&x[i+1]===y[i+1]&&x[i+2]===y[i+2]&&x[i+3]===y[i+3];
 const contrast=(data,i,j)=>Math.max(Math.abs(data[i]-data[j]),Math.abs(data[i+1]-data[j+1]),Math.abs(data[i+2]-data[j+2]));
 const candidates=[];let differentPixels=0;
 const canvas=browser?document.createElement('canvas'):null;
 if(canvas){canvas.width=width;canvas.height=height}
 const ctx=canvas?.getContext('2d'),d=ctx?.createImageData(width,height);
 for(let i=0;i<x.length;i+=4){
  if(equal(i)){if(d)d.data.set([Math.round(x[i]*.35),Math.round(x[i+1]*.35),Math.round(x[i+2]*.35),255],i);continue}
  differentPixels++;
  // Preserve the exact diff image, even when the effective metric accepts it.
  if(d)d.data.set([255,0,90,255],i);
  if(x[i+3]!==255||y[i+3]!==255||contrastPair(i)>policy.maxDelta)continue;
  const pixel=i/4,col=pixel%width,row=Math.floor(pixel/width);
  let unchanged=0,strong=false;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   if((!dx&&!dy)||col+dx<0||col+dx>=width||row+dy<0||row+dy>=height)continue;
   const j=((row+dy)*width+col+dx)*4;
   if(!equal(j)||x[j+3]!==255)continue;
   unchanged++;
   if(contrast(x,i,j)>=policy.minContrast&&contrast(y,i,j)>=policy.minContrast)strong=true;
  }
  if(unchanged>=2&&strong)candidates.push(i);
 }
 function contrastPair(i){return Math.max(Math.abs(x[i]-y[i]),Math.abs(x[i+1]-y[i+1]),Math.abs(x[i+2]-y[i+2]))}
 // All-or-nothing cap: widespread edge recoloring cannot be partially forgiven.
 const ignored=candidates.length*1_000_000<=width*height*policy.maxIgnoredPpm?candidates.length:0;
 const result={differentPixels,effectivePixels:differentPixels-ignored};
 if(ctx&&d){ctx.putImageData(d,0,0);return {...result,diff:canvas.toDataURL('image/png').split(',')[1]}}
 return result;
}
