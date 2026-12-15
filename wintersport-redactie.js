/* Daily editorial: independent of the model maps and their reloads. */
(function(){
  'use strict';
  var section=document.getElementById('ws-redactie');
  if(!section)return;
  var digest=section.querySelector('[data-digest]');
  var dt=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',dateStyle:'long',timeStyle:'short'});
  function n(tag, str){var el=document.createElement(tag);el.textContent=str;return el;}
  fetch('https://data.weerlab.nl/wintersport/redactie.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw Error();return r.json();}).then(function(d){
   var when=new Date(d.published_at); var age=(Date.now()-when.getTime())/3600000;
   if(d.version!==1||!Number.isFinite(age)||age < -1||age>60||typeof d.title!=='string'||typeof d.lead!=='string'||!Array.isArray(d.paragraphs)||!d.paragraphs.every(function(s){return typeof s==='string';}))return;
   var h=section.querySelector('h2');h.textContent=d.title;
   var stamp=n('time',(age>28?'Vorige editie · ':'')+dt.format(when)+' uur');stamp.dateTime=d.published_at;
   section.querySelector('[data-date]').replaceChildren(stamp);
   section.querySelector('[data-lead]').textContent=d.lead;
   var ref=document.createDocumentFragment();
   var regions=['Oostenrijk en Zwitserland','Franse Alpen','Italiaanse Alpen','Ardennen','Sauerland'];
   var highlights=section.querySelector('[data-austria]');
   var places=['Bad Kleinkirchheim','Kitzbühel','Salzburg','Ischgl'];
   var indices=places.map(function(place){
    var prefix=place+':';
    return d.paragraphs.findIndex(function(s){return s.startsWith(prefix)&&s.slice(prefix.length).trim();});
   });
   var showHighlights=highlights&&indices.every(function(i){return i>=0;});
   if(showHighlights){
    var cards=document.createDocumentFragment();
    places.forEach(function(place,i){
     var card=n('article','');
     card.append(n('h4',place),n('p',d.paragraphs[indices[i]].slice(place.length+1).trim()));
     cards.append(card);
    });
    highlights.querySelector('[data-austria-cards]').replaceChildren(cards);
    highlights.hidden=false;
   }
   d.paragraphs.forEach(function(s,i){
    if(showHighlights&&indices.includes(i))return;
    var region=regions.find(function(name){return s.startsWith(name+':');});
    var copy=region?s.slice(region.length+1).trim():'';
    if(region&&copy){ref.append(n('h3',region));ref.append(n('p',copy));}
    else ref.append(n('p',s));
   });
   if(d.comparison&&d.models){
    ref.append(n('h3','Wat de modellen laten zien'));
    ref.append(n('p',d.comparison));
    var p=n('p','Modelruns: ECMWF '+String(d.models.ecmwf)+' · C-LAEF '+String(d.models.claef));p.className='meta';ref.append(p);
   }
   digest.replaceChildren(ref);
   section.hidden=false;
   document.dispatchEvent(new Event("ws-editorial-ready"));
  }).catch(function(){ /* No editorial data must never block the other features. */ });
})();