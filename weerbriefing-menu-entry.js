/* Register the briefing even if the cached general menu catalog predates it. */
if(typeof MENU_PRODUCTS!=="undefined"&&Array.isArray(MENU_PRODUCTS)){
 const briefingMenuEntry={"id": "weerbriefing", "name": "Weerbriefing", "description": "Landelijke meteorologische briefing voor de redactie", "category": "professioneel", "type": "vak", "section": "Studio", "icon": "tekst", "href": "index.html#weerbriefing", "src": "weerbriefing.html", "thumbnail": null, "facets": {}, "keywords": "weerbriefing briefing weer briefing ochtendbriefing ochtend-briefing ochtendupdate ochtendweer KNMI guidance weeranalyse weerbespreking meteorologische analyse synoptische analyse drukverdeling fronten ochtend landelijk redactie 04.00 4 uur modellen", "restricted": true};
 const existingBriefing=MENU_PRODUCTS.find(p=>p.id==="weerbriefing");
 if(existingBriefing)Object.assign(existingBriefing,briefingMenuEntry);else MENU_PRODUCTS.push(briefingMenuEntry);
}
