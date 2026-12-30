/* Kaartlaagherkenning in het browsertabblad, onafhankelijk per tab. */
(() => {
  'use strict';
  const themes = {
    weather: ['#124e76', '<path d="M5 18h23M8 11h6m4 0h8M8 25h6m4 0h8"/>'],
    temperature: ['#c62828', '<path d="M13 18V7a3 3 0 0 1 6 0v11a6 6 0 1 1-6 0ZM16 11v11"/><circle cx="16" cy="23" r="1" fill="white"/>'],
    rain: ['#1768ca', '<path d="M16 5c-3 5-9 10-9 15a9 9 0 0 0 18 0c0-5-6-10-9-15Z"/>'],
    radar: ['#2544a5', '<circle cx="16" cy="16" r="11"/><circle cx="16" cy="16" r="5"/><path d="m16 16 9-9"/>'],
    wind: ['#16805c', '<path d="M5 11h15a4 4 0 1 0-4-4M5 17h21M5 23h12a3 3 0 1 1-3 3"/>'],
    gust: ['#6c38ad', '<path d="m18 4-11 15h9l-2 9 12-15h-9Z"/>'],
    cloud: ['#637184', '<path d="M9 24a6 6 0 0 1-1-12 8 8 0 0 1 15-1 6 6 0 0 1 0 13Z"/>'],
    sun: ['#a56600', '<circle cx="16" cy="16" r="6"/><path d="M16 3v4m0 18v4M3 16h4m18 0h4M7 7l3 3m12 12 3 3M7 25l3-3m12-12 3-3"/>'],
    snow: ['#127e97', '<path d="M16 4v24M6 10l20 12M6 22l20-12M12 7l4 4 4-4m-8 18 4-4 4 4"/>'],
    visibility: ['#617454', '<path d="M4 16s5-8 12-8 12 8 12 8-5 8-12 8S4 16 4 16Z"/><circle cx="16" cy="16" r="3"/>']
  };
  const labels = {
    weather:['Significant weer','weather'],t2m:['Temperatuur','temperature'],td2m:['Dauwpunt','temperature'],rh:['Luchtvochtigheid','rain'],cape:['CAPE','temperature'],
    windchill:['Gevoelstemperatuur','temperature'],t850:['Temperatuur 850 hPa','temperature'],t500:['Temperatuur 500 hPa','temperature'],
    rate:['Neerslag','rain'],rateQuarter:['Neerslag per kwartier','rain'],rainNow:['Neerslag, moment','rain'],ptot:['Neerslagsom','rain'],ptypeMap:['Neerslagtype','rain'],radar:['Gesimuleerde radar','radar'],
    ws:['Windkracht','wind'],windDir:['Windrichting','wind'],gust:['Windstoten','gust'],gustMax:['Hoogste windstoot','gust'],wind100:['Wind op 100 m','wind'],wind300:['Straalstroom','wind'],
    cloudBase:['Wolkenbasis','cloud'],clouds:['Bewolking','cloud'],cloudTotal:['Totale bewolking','cloud'],cloudLowFirst:['Bewolking L/M/H','cloud'],cloudRgb:['Wolkenlagen','cloud'],
    cloudHigh:['Hoge bewolking','cloud'],cloudMiddle:['Middelbare bewolking','cloud'],cloudLow:['Lage bewolking','cloud'],
    sun:['Zonduur','sun'],sunTotal:['Zonuren','sun'],frz:['0 °C-niveau','snow'],sdep:['Sneeuwhoogte','snow'],snow1:['Sneeuwval 1 uur','snow'],snow3:['Sneeuwval 3 uur','snow'],snowSum:['Sneeuwval totaal','snow'],vis:['Zicht','visibility']
  };
  let originalIcon, generatedIcon;
  const identity = (layer, hours) => {
    if (!Object.hasOwn(labels,layer)) return null;
    const [label, theme] = labels[layer], [color, path] = themes[theme];
    const suffix = layer==='ptot' && ['0','1','3','6','12','24'].includes(String(hours))
      ? (String(hours)==='0'?' · sinds modelstart':' · '+hours+' uur') : '';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="'+color+'"/><g stroke="white" fill="none" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round">'+path+'</g></svg>';
    return {title:label+suffix+' · Vierluik · Weerlab',icon:'data:image/svg+xml,'+encodeURIComponent(svg)};
  };
  function setIcon(icon){
    if(!generatedIcon){
      originalIcon=document.querySelector('link[rel="icon"]');
      generatedIcon=document.createElement('link');
      generatedIcon.rel='icon';generatedIcon.type='image/svg+xml';
      if(originalIcon)originalIcon.replaceWith(generatedIcon);else document.head.append(generatedIcon);
    }
    if(generatedIcon.getAttribute('href')!==icon)generatedIcon.setAttribute('href',icon);
  }
  function apply(layer,hours){
    const value=identity(layer,hours);
    if(!value)return false;
    setIcon(value.icon);
    if(document.title!==value.title)document.title=value.title;
    return true;
  }
  function reset(){
    if(!generatedIcon)return;
    if(originalIcon)generatedIcon.replaceWith(originalIcon);else generatedIcon.remove();
    generatedIcon=null;originalIcon=null;
  }
  const isMosRoute = route => /^(?:speciale-mos-mix|mosmix(?:-[a-z0-9-]+)?)(?:\?|$)/i.test(String(route||''));
  function applyMos(){setIcon('mosmix-tab.svg?v=20261222-m');}
  function applyBriefing(){setIcon('weerbriefing-tab.svg?v=20261222-w');}
  function applyPlume(){setIcon('pluim-tab.svg?v=20261222-p');}
  window.WeerlabTabIdentity=Object.freeze({identity,apply,reset,isMosRoute,applyMos,applyBriefing,applyPlume});
})();
