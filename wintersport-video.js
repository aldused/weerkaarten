/* Latest published 96-hour snowfall animation, independent of dashboard data. */
(function(){
  "use strict";
  var root=document.querySelector("#ws-snow-video");
  if(!root)return;
  var video=root.querySelector("video"), info=root.querySelector("#ws-snow-video-info"),
    player=root.querySelector(".ws-snow-video-player"), save=root.querySelector("#ws-snow-video-download");
  var origin="https://data.weerlab.nl", prefix="/wintersport/video/",
    feed=origin+prefix+"latest.json", expected=origin+prefix+"verse-sneeuw-laatste.mp4";
  var datefmt=new Intl.DateTimeFormat("nl-NL",{timeZone:"Europe/Amsterdam",weekday:"short",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  function stamp(t){return typeof t==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|\+00:00)$/.test(t)?Date.parse(t):NaN;}
  function showUnavailable(){
    player.hidden=true;save.removeAttribute("href");video.removeAttribute("src");
    info.textContent="Er is op dit moment geen sneeuwanimatie beschikbaar.";
  }
  video.addEventListener("error",function(){if(video.getAttribute("src"))showUnavailable();});
  // Cross-origin download attributes can be ignored. Download on request only.
  save.addEventListener("click",function(event){
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||!save.href||save.dataset.direct)return;
    event.preventDefault();
    var url=save.href;
    if(save.dataset.loading)return;
    save.dataset.loading="true";
    save.textContent="MP4 ophalen…";
    fetch(url,{credentials:"omit",redirect:"error"}).then(function(r){
      if(!r.ok)throw Error("Geen MP4");
      return r.blob();
    }).then(function(blob){
      var object=URL.createObjectURL(blob), a=document.createElement("a");
      a.href=object;a.download=save.download;document.body.append(a);a.click();a.remove();
      window.setTimeout(function(){URL.revokeObjectURL(object);},1000);
    }).catch(function(){
      save.textContent="Open MP4 om op te slaan ↗";
      save.dataset.direct="true";
    }).finally(function(){
      delete save.dataset.loading;
      if(!save.dataset.direct)save.textContent="Download MP4 ↓";
    });
  });
  fetch(feed,{cache:"no-cache",credentials:"omit",redirect:"error"}).then(function(r){
    if(!r.ok)throw Error("Geen animatieoverzicht");
    return r.json();
  }).then(function(data){
    var parsed=data&&[stamp(data.published_at),stamp(data.reference_utc),stamp(data.valid_start_utc),stamp(data.valid_end_utc)];
    if(!parsed||!parsed.every(Number.isFinite)||!/^\d{4}-\d{2}-\d{2}$/.test(data.date)||typeof data.model!=="string"||!data.model.trim()||data.model.length>100||data.video_url!==expected||
      parsed[1]>parsed[2]||parsed[3]-parsed[2]!==96*3600000)throw Error("Ongeldige animatie");
    var url=new URL(expected);url.searchParams.set("v",new Date(parsed[0]).toISOString());
    info.textContent=datefmt.format(parsed[2])+" uur t/m "+datefmt.format(parsed[3])+" uur (Nederlandse tijd). Bijgewerkt "+datefmt.format(parsed[0])+" uur · "+data.model.trim()+".";
    video.src=url.href;save.href=url.href;
    player.hidden=false;
  }).catch(showUnavailable);
})();
