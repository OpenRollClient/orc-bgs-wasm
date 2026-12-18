// Width, usable depth, typical room count per floor and side of the public hall.
// A single entrance axis connects each pair of wings. A hall may face several shops.
const plans={
  Cottage:   [18,12,[2,2],0],
  Inn:       [24,21,[4,4],0],
  Smithy:    [24,17,[4,2],0],
  Shrine:    [22,22,[4,2],0],
  Guardhouse:[20,19,[4,2],-1],
  Apothecary:[20,16,[4,2],-1],
  Guildhall: [26,21,[4,4],1],
  Tower:     [18,12,[2,2,2],-1]
}

export function building(template,seed,type,levels,pairs,edge){
  const result=structuredClone(template)
  result.seed=seed
  const d=result.dwelling
  let state=seed>>>0
  function pick(n){
    state=(Math.imul(state,1664525)+1013904223)>>>0
    return Math.floor(state/4294967296*n)
  }
  const [span,depth,standard,hall]=plans[type]??plans.Cottage
  const width=span+pick(2)
  const counts=Array.from({length:levels},(_,i)=>pairs?pairs*2:standard[i]??2)
  const height=Math.min(28,Math.max(depth+pick(3)+4,Math.max(...counts)*4+4))
  const x=Math.floor((result.width-width)/2),y=Math.floor((result.height-height)/2)
  const axis=x+Math.floor(width/2)
  d.footprint={origin:{a:x,b:y},width,height}
  d.entryEdge=edge
  const towards=i=>edge?y+height-1-i:y+i
  d.stairLandings=[{a:axis,b:towards(height-4-pick(2))},{a:axis,b:towards(3+pick(2))}].slice(0,levels-1)
  const mirror=pick(2)
  d.floors=counts.map((count,id)=>{
    const rooms=[]
    const large=id===0&&hall>=0
    const sides=[[],[]]
    for(let i=0;i<count;i++){
      // Reserve a full wing for the sanctuary or council room. The other
      // side holds its service rooms in order of increasing privacy.
      const wing=large&&count===4?(i===hall?hall:1-hall):i%2
      sides[wing^mirror].push(i)
    }
    sides.forEach((indices,side)=>{
      const capacity=side?x+width-axis-3:axis-x-2
      const remaining=height-4-2*(indices.length-1)
      const lengths=indices.map(()=>4)
      for(let extra=remaining-4*indices.length;extra>0;extra--){
        const index=large&&indices.includes(hall)&&pick(3)?indices.indexOf(hall):pick(indices.length)
        lengths[index]++
      }
      let offset=2
      indices.forEach((i,j)=>{
        const grand=large&&i===hall
        const w=grand?capacity:Math.max(4,capacity-pick(4))
        const h=grand?lengths[j]:Math.max(4,lengths[j]-pick(Math.ceil(lengths[j]/3)))
        const start=offset+pick(lengths[j]-h+1)
        rooms[i]={id:100*(id+1)+i+1,role:i+1,width:w,height:h,position:{
          a:side?axis+2:axis-1-w,b:Math.min(towards(start),towards(start+h-1))
        }}
        offset+=lengths[j]+2
      })
    })
    return {id,rooms}
  })
  return result
}
