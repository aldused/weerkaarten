/* Four-day view of the existing resort data. No data calls of its own. */
(function(){
 "use strict";
 var H=3600000, tz="Europe/Amsterdam", keyFormat=new Intl.DateTimeFormat("sv-SE",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}), weekdayFormat=new Intl.DateTimeFormat("nl-NL",{timeZone:tz,weekday:"long"});
 var NS="http://www.w3.org/2000/svg";
 var svgArt={
  cloud:'<path d="M37 67H29a14 14 0 0 1-2-28c2-12 11-20 23-20 12 0 21 7 24 18 11 0 19 6 19 15 0 9-7 15-17 15H37Z"/>',
  sun:'<circle cx="50" cy="50" r="20"/><path d="M50 12v10m0 56v10M12 50h10m56 0h10M23 23l7 7m40 40 7 7M23 77l7-7m40-40 7-7"/>',
  part:'<g stroke="#ffd842"><circle cx="37" cy="35" r="15"/><path d="M37 7v7M10 35h7m1-19 5 5m31-5-5 5m15 14h-7"/></g><path fill="#152d7c" d="M39 69H32a13 13 0 0 1-2-26c2-10 10-17 20-17 11 0 19 7 22 17 10 0 17 5 17 13 0 8-7 13-16 13Z"/>',
  snow:'<path d="M36 58H29a11 11 0 0 1-2-22c2-9 9-15 19-15 10 0 18 6 20 15 9 0 16 4 16 11 0 7-6 11-14 11"/><path d="M50 59v31M36.6 67l26.8 15.5m0-15.5L36.6 82.5M50 66l-4-4m4 4 4-4m-4 22-4 4m4-4 4 4"/>',
  rain:'<path d="M36 57H29a11 11 0 0 1-2-22c2-9 9-15 19-15 10 0 18 6 20 15 9 0 16 4 16 11 0 7-6 11-14 11Z"/><path d="m38 67-5 12m19-12-5 12m19-12-5 12"/>',
  thermo:'<path d="M45 51V18a9 9 0 0 1 18 0v33a19 19 0 1 1-18 0Z"/><path d="M54 33v31m16-39h8m-8 12h8" stroke-width="4"/><circle cx="54" cy="67" r="7" fill="white"/>',
  mountain:'<path d="M4 82 32 41l12 15 15-29 37 55Z" fill="#8792bd" stroke="none"/><path d="M47 48 59 27l14 21-8-4-6 5-6-5Z" fill="white" stroke="none"/>',
  wind:'<circle cx="50" cy="50" r="38"/><path d="M50 70V31m-13 13 13-13 13 13" class="four-arrow"/>'
 };
 var labels={cloud:"Bewolkt",sun:"Zonnig",part:"Zon en wolken",snow:"Sneeuw",rain:"Regen",thermo:"Minimum- en maximumtemperatuur",mountain:"Nulgradenniveau",wind:"Windrichting en windkracht"};
 function icon(name,angle){
   var s=document.createElementNS(NS,"svg");
   s.setAttribute("viewBox","0 0 100 100"); s.setAttribute("fill","none"); s.setAttribute("stroke", name==="sun"?"#ffd842":"white");s.setAttribute("stroke-width","5");
   s.setAttribute("stroke-linejoin","round");s.setAttribute("stroke-linecap","round");s.setAttribute("role","img");s.setAttribute("aria-label",labels[name]);
   s.innerHTML=svgArt[name];
   if(name==="wind") {
    var a=s.querySelector(".four-arrow");
    if(Number.isFinite(angle))a.setAttribute("transform","rotate("+((angle+180)%360)+",50,50)");else a.remove();
   }
   return s;
 }
 function elem(tag,s,cl){var x=document.createElement(tag);if(s)x.textContent=s;if(cl)x.className=cl;return x;}
 function numbers(a){return (a||[]).filter(Number.isFinite);}
 function values(a,idx){return (a?idx.map(function(i){return a[i];}):[]);}
 function mean(a){return a.length?a.reduce(function(x,y){return x+y;},0)/a.length:null;}
 function sum(a){return a.reduce(function(x,y){return x+y;},0);}
 function dates(now){
   var k=keyFormat.format(now||new Date()), mid=new Date(k+"T12:00Z");
   return [1,2,3,4,5].map(function(i){return new Date(+mid+i*24*H);});
 }
 function localMidnight(key){
   var guess=Date.parse(key+"T00:00Z");
   var fmt=new Intl.DateTimeFormat("nl-NL",{timeZone:tz,hourCycle:"h23",hour:"2-digit"});
   return guess-Number(fmt.format(new Date(guess)))*H;
 }
 function bft(kmh){
   var t=[1,6,12,20,29,39,50,62,75,89,103,118];var i=t.findIndex(function(x){return kmh<x;});return i<0?12:i;
 }
 function sample(model,kind,day,next,point){
   if(!model || !Array.isArray(model.tijden))return null;
   var i=[], ri=[], start=localMidnight(keyFormat.format(day)), end=localMidnight(keyFormat.format(next));
   point=point||"berg";
   var stepped=kind!=="ecmwf", r=stepped?model.reeks&&model.reeks[point]:model;
   if(!r)return null;
   var ts=model.tijden.map(Date.parse), step=(kind==="claef"?1:3)*H;
   var before=ts.findIndex(function(t,n){return t<=start&&(n===ts.length-1||ts[n+1]>start);});
   var after=ts.findIndex(function(t){return t>=end;});
   ts.forEach(function(t,n){if(t>=start&&t<end)i.push(n);if(t>start&&t<=end)ri.push(n);});
   if(before<0||after<0||!i.length)return null;
   for(var k=before+1;k<=after;k++){
     var expected=kind==="metno"&&r.neerslagduur_uren?r.neerslagduur_uren[k]*H:step;
     if(!expected||ts[k]-ts[k-1]!==expected)return null;
   }
   var sunlight=i.filter(function(n){return ts[n]>=start+7*H&&ts[n]<=start+17*H;});
   var t=values(stepped?r.t:r.t&&r.t[point],i), w=values(r.wind,i), cloud=numbers(values(r.bewolking,sunlight));
   var steps=stepped?r.neerslag:(r.neerslag_cum||[]).map(function(x,n,a){return n&&Number.isFinite(x)&&Number.isFinite(a[n-1])?Math.max(0,x-a[n-1]):null;});
   var frozen=stepped?r.sneeuw_cm:r.sneeuw_cm&&r.sneeuw_cm[point];
   var precip=values(steps,ri), weatherHours=ri.filter(function(n){return ts[n]>=start+7*H&&ts[n]<=start+18*H;});
   var wPrecip=values(steps,weatherHours), snowy=values(frozen,weatherHours), wet=precip.length&&precip.every(Number.isFinite)?sum(precip):null;
   var dayWet=wPrecip.length&&wPrecip.every(Number.isFinite)?sum(wPrecip):null, snow=snowy.length&&snowy.every(Number.isFinite)?sum(snowy):null;
   var noon=start+12*H, zeroIndex=i.filter(function(n){return r.nulgraden&&Number.isFinite(r.nulgraden[n]);}).sort(function(a,b){return Math.abs(noon-ts[a])-Math.abs(noon-ts[b]);})[0];
   var zeroLevel=zeroIndex===undefined?null:r.nulgraden[zeroIndex];
   var zeroClamped=Number.isFinite(zeroLevel)&&Number.isFinite(r.z_orog)&&Math.abs(zeroLevel-r.z_orog-2)<=1.5;
   var wvals=numbers(w), wmax=wvals.length===w.length?Math.max.apply(null,wvals):null;
   var direction=wmax>=1&&wmax!==null&&r.windrichting?r.windrichting[i[w.indexOf(wmax)]]:null, dirs=["N","NNO","NO","ONO","O","OZO","ZO","ZZO","Z","ZZW","ZW","WZW","W","WNW","NW","NNW"];
   var cloudAvg=mean(cloud), wx=snow!==null&&snow>=.5?"snow":dayWet!==null&&dayWet>=.7?"rain":cloudAvg===null?null:cloudAvg<25?"sun":cloudAvg<72?"part":"cloud";
   return { model:model.naam,low:t.every(Number.isFinite)?Math.min.apply(null,t):null,high:t.every(Number.isFinite)?Math.max.apply(null,t):null,weather:wx,limit:zeroLevel,zeroClamped:zeroClamped, windKmh:wmax, windTime:wmax===null?null:ts[i[w.indexOf(wmax)]],wind:Number.isFinite(wmax)?bft(wmax):null,angle:Number.isFinite(direction)?direction:null,dir:Number.isFinite(direction)?dirs[(Math.round(direction/22.5)+16)%16]:null };
 }
 function render(report,grid,help,now){
   var day=dates(now), m=report.modellen||{}, g=report.gebied||{}, city=g.type==="city", point=city?"dal":"berg";
   var alt=g.punten&&g.punten[point]&&g.punten[point].hoogte;
   grid.replaceChildren();
   var modelNames=new Set();
   var rows=day.slice(0,4).map(function(d,i){return [city?sample(m.metno,"metno",d,day[i+1],point):sample(m.ecmwf,"ecmwf",d,day[i+1],point),sample(m.claef,"claef",d,day[i+1],point)];});
   var complete=function(r){return r&&Number.isFinite(r.low)&&Number.isFinite(r.high);};
   var preference=rows.every(function(r){return complete(r[0]);})?0:rows.every(function(r){return complete(r[1]);})?1:-1;
   day.slice(0,4).forEach(function(d,i){
    var byModel=rows[i], r=preference>=0?byModel[preference]:(byModel.find(complete)||byModel.find(Boolean)||{});
    if(r.model)modelNames.add(r.model);
    var zero=Number.isFinite(r.limit)?r:(byModel[0]||{});
    if(Number.isFinite(zero.limit)&&zero.model)modelNames.add(zero.model);
    var dir=r.dir, angle=r.angle, windBft=r.wind;
    // Keep speed and direction paired when using fallback data.
    if(!dir&&r.wind!==0&&r.model&&r.model===m.ecmwf?.naam&&Number.isFinite(r.windTime)&&m.claef?.reeks?.[point]){
      var rc=m.claef.reeks[point], nc=m.claef.tijden.map(Date.parse).indexOf(r.windTime), wc=rc.wind?.[nc], dc=rc.windrichting?.[nc];
      if(Number.isFinite(wc)&&wc>=1&&Number.isFinite(dc)){
        var names=["N","NNO","NO","ONO","O","OZO","ZO","ZZO","Z","ZZW","ZW","WZW","W","WNW","NW","NNW"];
        dir=names[(Math.round(dc/22.5)+16)%16];angle=dc;windBft=bft(wc);modelNames.add(m.claef.naam);
      }
    }
    var c=elem("div",null,"ws-fourday-col");c.append(elem("h3",weekdayFormat.format(d)));
    c.append(r.weather?icon(r.weather):elem("span","—"));
    if(r.weather)c.children[1].classList.add("ws-fourday-icon");
    var row=function(n,s){var e=elem("div",null,"ws-fourday-row");e.append(icon(n),elem("span",s));return e;};
    var f=function(x){return Number.isFinite(x)?Math.round(x)+"°":"—";};
    c.append(row("thermo",f(r.low)+" / "+f(r.high)),row("mountain",Number.isFinite(zero.limit)?(zero.zeroClamped?"< "+Math.floor(zero.limit/50)*50:Math.round(zero.limit/100)*100)+" m":"—"));
    var wind=elem("div",null,"ws-fourday-row"), w=elem("span",null,"ws-fourday-windcopy");
    w.append(elem("span",dir||(windBft===0?"Windstil":"—")),elem("span",Number.isFinite(windBft)?windBft+" Bft":"—"));
    wind.append(icon("wind",angle),w);c.append(wind);grid.append(c);
   });
   help.textContent=(Number.isFinite(alt)?"Temperatuur uit de modeltijdstappen van de hele dag en weerbeeld overdag, bij het "+(city?"stadspunt":"bergpunt")+" ("+alt+" m). ":"")+"Bergsymbool: nulgradenniveau rond het middaguur, niet de sneeuwvalgrens; — betekent geen bruikbare waarde. Wind op 10 m, sterkste berekende gewone wind (bij ontbrekende ECMWF-richting de C-LAEF-wind op hetzelfde tijdstip, indien beschikbaar); windrichting geeft aan waar de wind vandaan komt. De pijl wijst waarheen de wind waait. "+(modelNames.size?"Modellen: "+Array.from(modelNames).join(", ")+".":"Geen vier volledige modeldagen beschikbaar.");
 }
 window.WSFourDay={render:render,sample:sample,dates:dates};
})();
