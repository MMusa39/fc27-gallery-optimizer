// FC 27 Gallery set catalog: all 256 sets with their exact size, requirement and grade
// thresholds (D, C, B, A, S), plus the Gallery Tokens for an S grade.
// Snapshot taken 2026-12-11. Row format:
//   category | setId | name | cards | requirement | thresholds | S-grade tokens | menOrWomen
// requirement: c<clubId>, l<leagueId>, or a rarity-set code handled in RARITY_RULES.
(function (root) {
  const CATEGORIES = ["Rarities", "Premier League / Barclays WSL", "LALIGA EA SPORTS / Liga F Moeve",
    "Bundesliga / Frauen-Bundesliga", "Ligue 1 McDonald's / Arkema PL", "Serie A Enilive", "ROSHN Saudi League",
    "MLS", "National Women's Soccer League", "Liga Portugal", "Trendyol Süper Lig", "Liga BBVA MX", "Leagues"];

  const ROWS = `
0|127|Season 1|10|r150,r22,r71|1000,25000,60000,100000,150000|50|0
0|128|POTM|7|r42|10000,100000,150000,200000,250000|50|0
0|99|TOTW|20|r3/3|10,125000,175000,300000,550000|75|0
0|102|Heroes|5|r72|10,50000,75000,100000,200000|75|0
0|113|Holographics|5|f1112|10,75000,150000,200000,250000|75|0
0|114|Squad Foundations|4|r87|10,500,750,1000,1250|10|0
0|116|Starter Set|5|t1,t2,t3|10,250,500,1000,2000|5|0
0|181|Ultimate Scream|5|r151|1000,25000,50000,80000,115000|40|0
0|198|Hall of FUT|7|r9,r10|1000,15000,25000,40000,60000|75|0
0|197|Icons|5|r12|50000,75000,150000,200000,300000|100|0
0|256|Barclaysmen|10|r17|10000,125000,175000,210000,250000|75|0
1|30|Arsenal|20|c1|10,110000,700000,1300000,2500000|100|1
1|61|Aston Villa|15|c2|10,9000,40000,80000,150000|75|1
1|76|Birmingham City|15|c116019|10,300,500,700,1000|15|0
1|22|Bournemouth|15|c1943|10,1600,2800,4200,5900|20|0
1|17|Brentford|15|c1925|10,1400,2700,4000,5700|20|0
1|26|Brighton & Hove Albion|15|c1808|10,4000,13000,23500,42500|40|1
1|14|Charlton|15|c132867|10,300,500,700,1000|15|0
1|94|Chelsea|20|c5|10,50000,600000,900000,1500000|100|1
1|71|Coventry City|15|c1800|10,400,1100,1700,2400|20|0
1|85|Crystal Palace|15|c1799|10,3000,27500,30000,35000|40|0
1|56|Everton|15|c7|10,3000,15000,22500,36000|40|1
1|54|Fulham|15|c144|10,1500,2700,4000,5700|20|0
1|45|Hull City|15|c1952|10,400,700,1100,1500|20|0
1|6|Ipswich Town|15|c94|10,600,1400,2100,3000|20|0
1|20|Leeds United|15|c8|10,1100,2300,3400,4800|20|0
1|46|Liverpool|20|c9|10,60000,600000,1100000,2000000|100|1
1|25|London City Lionesses|15|c132176|10,5000,25000,31500,44000|40|0
1|49|Manchester City|20|c10|10,60000,700000,1300000,2500000|100|1
1|44|Manchester United|20|c11|10,20000,300000,700000,1500000|100|1
1|92|Newcastle United|15|c13|10,11500,154000,187500,250000|40|0
1|48|Nottingham Forest|15|c14|10,2100,7200,10700,15200|20|0
1|86|Sunderland|15|c106|10,2500,11000,15000,22500|40|0
1|8|Tottenham Hotspur|15|c18|10,9000,40000,100000,200000|75|1
1|9|West Ham|15|c116014|10,1400,2000,3200,4600|15|0
2|16|Athletic Club|15|c448|10,7000,52500,79000,128000|40|1
2|53|Atlético de Madrid|20|c240|10,20000,400000,700000,1300000|100|1
2|12|CA Osasuna|15|c479|10,1300,1800,2800,4100|15|0
2|81|Celta de Vigo|15|c450|10,1300,4600,7000,9900|20|0
2|89|Costa Adeje Tenerife|15|c116332|10,300,500,700,1000|15|0
2|62|Deportivo Alavés|15|c463|10,500,700,1100,1600|15|0
2|80|Elche CF|15|c468|10,500,1400,2000,2900|20|0
2|40|FC Badalona Women|15|c131125|10,600,800,1200,1800|15|0
2|68|FC Barcelona|20|c241|10,170000,1200000,1800000,2800000|100|1
2|13|Getafe CF|15|c1860|10,900,1300,2000,3000|15|0
2|11|Granada CF|15|c131391|10,400,600,1000,1400|15|0
2|24|Levante UD|15|c1853|10,500,700,1200,1700|15|0
2|97|Logroño United|15|c132629|10,300,500,700,1000|15|0
2|35|Madrid CFF|15|c116334|10,600,2400,3600,5100|20|0
2|90|Malaga CF|15|c573|10,300,400,700,900|15|0
2|79|Real Racing Club|15|c456|10,500,600,1000,1500|15|0
2|91|Rayo Vallecano|15|c480|10,1400,2200,3300,4700|20|0
2|41|RC Deportivo|15|c242|10,500,3700,5500,7800|20|0
2|2|RCD Espanyol|15|c452|10,800,1500,2300,3200|20|1
2|96|Real Betis Balompié|15|c449|10,1900,7300,10900,15400|20|0
2|74|Real Madrid|20|c243|10,70000,1000000,1400000,2100000|100|1
2|42|Real Sociedad|15|c457|10,3500,22000,37000,65000|40|1
2|84|SD Eibar|15|c116331|10,300,500,700,1000|15|0
2|32|Sevilla FC|15|c481|10,1500,4500,5500,7000|40|1
2|69|Valencia CF|15|c461|10,1300,1800,2800,4100|15|0
2|5|Villarreal CF|15|c483|10,1900,3500,5300,7500|20|0
3|65|Bayer 04 Leverkusen|15|c32|10,9000,70000,160000,325000|75|1
3|4|Borussia Dortmund|15|c22|10,13000,150000,320000,625000|75|0
3|31|Borussia Mönchengladbach|15|c23|10,1100,2400,3500,5000|20|0
3|59|Eintracht Frankfurt|15|c1824|10,9000,40000,80000,150000|75|1
3|10|FC Augsburg|15|c100409|10,800,1600,2400,3500|20|0
3|52|FC Bayern München|20|c21|10,60000,700000,1400000,2800000|100|1
3|15|FC Köln|15|c31|10,1000,1700,2500,3600|20|1
3|73|1. FC Nürnberg|15|c131386|10,400,600,1000,1400|15|0
3|64|FC Union Berlin|15|c1831|10,900,1300,2000,3000|15|1
3|33|FSV Mainz 05|15|c169|10,1000,2200,3400,4800|20|1
3|67|Hamburger SV|15|c28|10,500,1000,1400,2000|20|1
3|28|RB Leipzig|15|c112172|10,7000,40000,80000,175000|75|1
3|21|SC Freiburg|15|c25|10,2000,11500,18000,30000|40|1
3|47|SC Paderborn 07|15|c10030|10,400,600,1000,1400|15|0
3|57|Schalke 04|15|c34|10,400,600,1000,1400|15|0
3|38|SV Elversberg|15|c580|10,400,600,1000,1400|15|0
3|19|TSG Hoffenheim|15|c10029|10,3000,10000,100000,250000|75|1
3|37|VfB Stuttgart|15|c36|10,1500,4700,7000,9900|20|1
3|88|VfL Wolfsburg|15|c115998|10,4000,30000,46000,75000|40|0
3|34|Werder Bremen|15|c38|10,2000,5500,7500,11000|40|1
4|75|AJ Auxerre|15|c57|10,500,700,1000,1500|15|0
4|87|Angers SCO|15|c1530|10,500,700,1000,1500|15|0
4|98|AS Monaco|15|c69|10,1700,3100,4700,6600|20|0
4|78|ESTAC Troyes|15|c294|10,400,600,1000,1400|15|0
4|77|FC Fleury 91|15|c116036|10,1300,1900,3000,4300|15|0
4|60|FC Lorient|15|c217|10,500,700,1100,1600|15|0
4|23|FC Nantes|15|c116417|10,500,700,1200,1700|15|0
4|7|Le Havre AC|15|c1738|10,500,700,1100,1600|15|1
4|82|Le Mans FC|15|c1739|10,300,500,700,1000|15|0
4|43|LOSC Lille|15|c65|10,1300,2500,3700,5200|20|0
4|55|Montpellier Hérault SC|15|c116037|10,300,500,700,1000|15|0
4|1|OGC Nice|15|c72|10,1200,2000,3000,4200|20|0
4|18|Olympique de Marseille|15|c219|10,6000,50000,80000,150000|75|1
4|36|Olympique Lyonnais|15|c66|10,58000,170000,400000,800000|75|1
4|3|Paris FC|15|c111817|10,5000,20000,60000,125000|75|1
4|95|Paris Saint-Germain|20|c73|10,80000,900000,1700000,3100000|100|1
4|51|RC Strasbourg|15|c76|10,1500,5000,6500,9500|40|1
4|66|RC Lens|15|c64|10,1000,22500,38000,67000|40|0
4|58|Stade Brestois 29|15|c378|10,700,1000,1600,2300|15|0
4|27|Stade Rennais FC|15|c74|10,1100,4700,7000,9900|20|0
4|72|Toulouse FC|15|c1809|10,500,700,1100,1600|15|1
4|50|US Saint-Malo|15|c132861|10,300,500,700,1000|15|0
5|83|Bergamo Calcio|15|c115845|10,2200,3600,5400,7600|20|0
5|93|Bologna|15|c189|10,1300,2800,4100,5900|20|0
5|39|Cagliari|15|c1842|10,700,1000,1500,2200|15|0
5|63|Como|15|c1745|10,2000,13000,15500,19500|40|0
5|70|Fiorentina|15|c110374|10,1900,5600,8400,11800|20|0
5|123|Frosinone|15|c111657|10,200,320,480,720|15|0
5|126|Genoa|15|c110556|10,600,900,1400,2000|15|0
5|119|Juventus|15|c45|10,12000,60000,180000,375000|75|0
5|110|SS Lazio|15|c115841|10,2000,3400,5100,7200|20|0
5|124|Lecce|15|c347|10,500,800,1200,1700|15|0
5|107|Lombardia FC|15|c131682|10,41000,220000,440000,825000|75|0
5|29|Milano FC|15|c131681|10,10000,180000,400000,825000|75|0
5|105|Monza|15|c111811|10,500,700,1100,1700|15|0
5|112|Napoli|15|c48|10,13000,180000,280000,450000|75|0
5|125|Parma|15|c50|10,500,700,1100,1600|15|0
5|104|Roma|15|c52|10,10000,80000,160000,300000|75|0
5|118|Sassuolo|15|c111974|10,600,5100,7300,9565|20|0
5|117|Torino|15|c54|10,1100,1800,2700,3900|20|0
5|106|Udinese|15|c55|10,500,700,1200,1700|15|0
5|101|Venezia|15|c205|10,500,600,1000,1500|15|0
6|192|Abha|15|c113058|10,500,700,1100,1500|15|0
6|129|Al Ahli|15|c112387|10,1500,3500,5000,7500|20|0
6|146|Al Ettifaq|15|c112096|10,500,700,1100,1500|15|0
6|144|Al Faisaly|15|c112389|10,300,400,600,900|15|0
6|154|Al Fateh|15|c112390|10,400,500,800,1200|15|0
6|143|Al Fayha|15|c113057|10,400,500,800,1200|15|0
6|160|Al Hazem|15|c113222|10,300,400,600,900|15|0
6|190|Al Hilal|15|c605|10,3000,7500,11000,15500|20|0
6|196|Al Ittihad|15|c607|10,2500,3500,5500,8000|20|0
6|185|Al Khaleej|15|c112883|10,400,500,800,1200|15|0
6|138|Al Kholood|15|c131735|10,400,500,800,1200|15|0
6|153|Al Nassr|15|c112139|10,3000,11500,17000,24000|20|0
6|171|Al Qadsiah|15|c112391|10,1200,1700,2700,4000|15|0
6|195|Al Riyadh|15|c113037|10,400,500,800,1200|15|0
6|149|Al Shabab|15|c111674|10,500,1000,1500,2500|15|0
6|148|Al Taawoun|15|c112393|10,600,800,1300,1900|15|0
6|189|Diriyah|15|c113224|10,600,800,1300,1900|15|0
6|145|Neom SC|15|c131798|10,500,800,1200,1800|15|0
7|179|Atlanta United|15|c112885|10,500,700,1100,1500|15|0
7|188|Austin FC|15|c114161|10,500,700,1100,1500|15|0
7|139|CF Montréal|15|c111139|10,500,700,1100,1500|15|0
7|150|Charlotte FC|15|c114640|11,500,700,1100,1500|15|0
7|191|Chicago Fire FC|15|c693|10,500,700,1100,1500|15|0
7|158|Colorado Rapids|15|c694|10,500,700,1100,1500|15|0
7|169|Columbus Crew|15|c687|10,500,700,1100,1500|15|0
7|167|D.C. United|15|c688|10,500,700,1100,1500|15|0
7|186|FC Cincinnati|15|c113149|10,500,700,1100,1500|15|0
7|152|FC Dallas|15|c695|10,500,700,1100,1500|15|0
7|133|Houston Dynamo|15|c698|10,500,700,1100,1500|15|0
7|162|Inter Miami CF|15|c112893|10,2000,4000,5500,8000|20|0
7|137|LA Galaxy|15|c697|10,500,700,1100,1500|15|0
7|140|LAFC|15|c112996|10,1000,2000,3000,4000|20|0
7|176|Minnesota United|15|c111138|10,500,700,1100,1500|15|0
7|168|Nashville SC|15|c114162|10,500,700,1100,1500|15|0
7|184|New England Revolution|15|c691|10,500,700,1100,1500|15|0
7|163|New York City FC|15|c112828|10,500,700,1100,1500|15|0
7|175|Orlando City Soccer Club|15|c112606|10,500,700,1100,1500|15|0
7|164|Philadelphia Union|15|c112134|10,500,700,1100,1500|15|0
7|141|Portland Timbers|15|c111140|10,500,700,1100,1500|15|0
7|170|Real Salt Lake|15|c111065|10,500,700,1100,1500|15|0
7|156|New York Red Bulls|15|c689|10,500,700,1100,1500|15|0
7|132|San Diego FC|15|c131439|18,500,700,1100,1500|15|0
7|165|San Jose Earthquakes|15|c111928|10,500,700,1100,1500|15|0
7|194|Seattle Sounders FC|15|c111144|10,500,700,1100,1500|15|0
7|166|Sporting Kansas City|15|c696|10,500,700,1100,1500|15|0
7|174|St. Louis CITY SC|15|c113018|10,500,700,1100,1500|15|0
7|135|Toronto FC|15|c111651|10,500,700,1100,1500|15|0
7|147|Vancouver Whitecaps FC|15|c101112|10,500,700,1100,1500|15|0
8|187|Angel City FC|15|c116311|10,1800,2500,3750,5500|15|0
8|157|Bay Football Club|15|c131477|10,1600,2250,3500,5000|15|0
8|177|Boston Legacy FC|15|c132697|10,1000,1250,2250,3000|15|0
8|161|Chicago Stars FC|15|c116305|10,2700,3750,6000,8750|15|0
8|142|Denver Summit FC|15|c132698|10,2500,3500,6000,8500|15|0
8|182|Gotham FC|15|c116310|10,4000,24500,37000,52500|20|0
8|151|Houston Dash|15|c116306|10,1600,2250,3500,5250|15|0
8|178|Kansas City Current|15|c116309|10,5000,16000,24000,34500|20|0
8|180|North Carolina Courage|15|c116303|10,1100,1500,2500,3500|15|0
8|159|Orlando Pride|15|c116307|10,2700,3750,6000,8750|15|0
8|136|Portland Thorns FC|15|c116302|10,3800,5250,8250,12000|15|0
8|131|Racing Louisville FC|15|c116308|10,1000,1250,2250,3000|15|0
8|183|San Diego Wave FC|15|c116312|10,2200,3000,4750,7000|15|0
8|172|Seattle Reign FC|15|c116300|10,1500,2000,3250,4750|15|0
8|130|Utah Royals FC|15|c131478|10,1000,1500,2250,3250|15|0
8|134|Washington Spirit|15|c116304|10,2500,4000,5500,7500|15|0
9|214|Académico de Viseu FC|15|c112587|10,400,500,800,1200|15|0
9|204|Nacional da Madeira|15|c1891|10,500,700,1100,1500|15|0
9|207|Santa Clara|15|c1438|10,500,700,1100,1500|15|0
9|213|Estrela Amadora|15|c718|10,500,700,1100,1500|15|0
9|212|Casa Pia AC|15|c114510|10,500,700,1100,1500|15|0
9|203|FC Alverca|15|c717|10,500,700,1100,1500|15|0
9|208|FC Arouca|15|c112513|10,500,700,1100,1500|15|0
9|201|FC Famalicão|15|c112809|10,500,700,1100,1500|15|0
9|210|FC Porto|15|c236|10,1500,5000,8000,11000|20|0
9|206|Estoril Praia|15|c10020|10,500,700,1100,1500|15|0
9|199|Gil Vicente FC|15|c1888|10,500,700,1100,1500|15|0
9|205|Marítimo da Madeira|15|c1893|10,500,700,1100,1500|15|0
9|211|Moreirense FC|15|c1900|10,500,700,1100,1500|15|0
9|216|Rio Ave FC|15|c744|10,500,700,1100,1500|15|0
9|200|SC Braga|15|c1896|10,1000,2000,3500,4500|20|0
9|202|SL Benfica|15|c234|10,2000,9000,14000,20000|40|0
9|215|Sporting CP|15|c237|10,1500,5000,8000,11000|20|0
9|209|Vitória SC|15|c1887|10,500,700,1100,1500|15|0
10|240|Amed Sportif Faaliyetler|15|c132392|10,500,700,1100,1500|15|0
10|236|Arca Çorum FK|15|c132868|10,500,700,1100,1500|15|0
10|255|Beşiktaş JK|15|c327|10,2000,15000,25000,40000|40|0
10|250|Çaykur Rizespor|15|c101037|10,500,700,1100,1500|15|0
10|244|Corendon Alanyaspor|15|c113142|10,500,700,1100,1500|15|0
10|224|Erzurumspor Futbol Kulübü|15|c749|10,500,700,1100,1500|15|0
10|254|Eyüpspor|15|c131174|10,500,700,1100,1500|15|0
10|220|Fenerbahçe SK|15|c326|10,2000,15000,25000,40000|40|0
10|252|Galatasaray SK|15|c325|10,4000,35000,60000,100000|40|0
10|241|Gaziantep FK|15|c110776|10,500,700,1100,1500|15|0
10|242|Gençlerbirliği SK|15|c101025|10,500,700,1100,1500|15|0
10|243|Göztepe SK|15|c101026|10,500,700,1100,1500|15|0
10|230|İstanbul Başakşehir FK|15|c101014|10,500,700,1100,1500|15|0
10|237|Kasımpaşa SK|15|c111339|10,500,700,1100,1500|15|0
10|239|Kocaelispor|15|c101032|10,500,700,1100,1500|15|0
10|248|Samsunspor A.Ş|15|c748|10,500,700,1100,1500|15|0
10|225|Trabzonspor|15|c436|10,3000,25000,50000,90000|40|0
10|249|Tümosan Konyaspor|15|c101033|10,500,700,1100,1500|15|0
11|218|Atlante FC|15|c101116|10,400,500,800,1200|15|0
11|219|Atlas FC|15|c101114|10,500,700,1100,1500|15|0
11|233|Atlético de San Luis|15|c112678|10,500,700,1100,1500|15|0
11|226|CF Cruz Azul|15|c1878|5,500,700,1100,1500|15|0
11|227|CF Monterrey|15|c1032|10,500,700,1100,1500|15|0
11|235|Club América|15|c1879|10,500,700,1100,1500|15|0
11|221|Club Deportivo Guadalajara|15|c1880|10,500,700,1100,1500|15|0
11|231|Club León|15|c110781|10,500,700,1100,1500|15|0
11|223|Club Necaxa|15|c101121|10,400,500,800,1200|15|0
11|246|Club Pachuca|15|c110147|10,500,700,1100,1500|15|0
11|232|Club Puebla|15|c110152|10,500,700,1100,1500|15|0
11|228|Club Santos Laguna|15|c110144|10,500,700,1100,1500|15|0
11|222|Club Tigres UANL|15|c1970|10,500,700,1100,1500|15|0
11|245|Club Tijuana|15|c111678|10,500,700,1100,1500|15|0
11|247|Deportivo Toluca FC|15|c1882|10,500,700,1100,1500|15|0
11|253|FC Juárez|15|c113134|10,500,700,1100,1500|15|0
11|234|Pumas UNAM|15|c1881|10,500,700,1100,1500|15|0
11|238|Querétaro FC|15|c110150|10,400,500,800,1200|15|0
12|108|Premier League|30|l13|10,400000,800000,1900000,4000000|100|0
12|100|Barclays WSL|30|l2216|10,200000,725000,1900000,4000000|100|0
12|111|Ligue 1 McDonald's|30|l16|10,75000,275000,1600000,4000000|100|0
12|115|Arkema PL|30|l2218|10,75000,575000,1800000,4000000|100|0
12|109|LALIGA EA SPORTS|30|l53|10,275000,725000,1900000,4000000|100|0
12|121|Liga F Moeve|30|l2222|10,125000,625000,1800000,4000000|100|0
12|103|Serie A Enilive|30|l31|10,100000,425000,1500000,3500000|100|0
12|122|Bundesliga|30|l19|10,100000,400000,1500000,3500000|100|0
12|120|Frauen-Bundesliga|30|l2215|10,50000,200000,1400000,3500000|100|0
12|155|ROSHN Saudi Pro League|30|l350|10,35000,135000,1000000,2500000|100|0
12|173|MLS|30|l39|10,15000,30000,500000,1500000|100|0
12|193|NWSL|30|l2221|10,65000,330000,1600000,4000000|100|0
12|217|Liga Portugal|30|l308|10,15000,30000,750000,2000000|100|0
12|229|Liga BBVA MX|30|l341|10,3000,10000,75000,200000|100|0
12|251|Trendyol Süper Lig|30|l68|10,15000,30000,750000,2000000|100|0
`;

  // Rarity sets, verified against the qualifying players FUTNEXT lists for each set.
  // ctx.rarityName(rareflag) returns EA's localized rarity name ("POTM Serie A", ...).
  const HERO_CLUB = 114605, ICON_CLUB = 112658, HOF_CLUB = 132794;
  const RARITY_RULES = {
    127: c => [150, 22, 71].includes(c.rareflag),                          // Season 1: OTW, Destined for Glory, Future Stars
    128: (c, ctx) => /^POTM\b/i.test(ctx.rarityName(c.rareflag)),           // POTM (every league's POTM)
    99: c => c.rareflag === 3 || c.rareflag === 19,                         // TOTW, incl. FUT Champions (red) TOTW versions
    102: c => c.club === HERO_CLUB,                                          // Heroes (any hero version)
    113: c => !!c.holo,                                                      // Holographics
    114: c => c.rareflag === 87,                                             // Squad Foundations
    116: () => true,                                                         // Starter Set (any card)
    181: (c, ctx) => /Ultimate Scream/i.test(ctx.rarityName(c.rareflag)),   // Ultimate Scream incl. Retro and Hero
    198: c => c.club === HOF_CLUB,                                           // Hall of FUT
    197: c => c.club === ICON_CLUB,                                          // Icons (any icon version)
    256: (c, ctx) => /Barclaysmen/i.test(ctx.rarityName(c.rareflag)),       // Barclaysmen incl. Hero and ICON
  };

  function parse() {
    return ROWS.trim().split("\n").map(line => {
      const [cat, id, name, size, req, thr, tokens, mw] = line.split("|");
      return {
        cat: CATEGORIES[+cat], catIndex: +cat, id: +id, name, size: +size, req,
        grades: thr.split(",").map(Number), sTokens: +tokens, menOrWomen: mw === "1",
      };
    });
  }

  // Convert FUTNEXT's live category list (as its Gallery screen loads it) into SETS format.
  function fromFutnext(cats) {
    const out = [];
    (cats || []).forEach(c => (c.sets || []).forEach(s => {
      const imgs = s.images || [];
      const club = imgs.find(i => i.type === "club"), league = imgs.find(i => i.type === "league");
      let req;
      if (club) req = "c" + club.id;
      else if (league) req = "l" + league.id;
      else if (imgs.some(i => i.type === "foil")) req = "f";
      else if (imgs.some(i => i.type === "tier")) req = "t";
      else req = imgs.filter(i => i.type === "rarity").map(i => "r" + i.id).join(",");
      const grades = (s.grades || []).map(g => g.threshold);
      const last = (s.grades || [])[grades.length - 1];
      const sTokens = last ? (last.rewards || []).filter(r => r.type === "event_token_1").reduce((a, r) => a + (r.value || 0), 0) : 0;
      out.push({ cat: c.name, id: s.id, name: s.name, size: s.requiredCards, req, grades, sTokens,
        menOrWomen: /Men or Women/i.test(s.description || "") });
    }));
    return out;
  }

  // Returns a predicate for the set. ctx: { linkedTeam(clubId) -> men's club id, rarityName(rareflag) }
  function matcher(set, ctx) {
    if (RARITY_RULES[set.id]) return c => RARITY_RULES[set.id](c, ctx);
    // Name-based requirements (used by the hosted set list for sets added after this version):
    //   club:<name>  league:<name>  rarity:<text in EA's rarity name>  holo  any
    const named = /^(club|league|rarity):(.+)$/i.exec(set.req || "");
    if (named) {
      const kind = named[1].toLowerCase(), name = named[2].trim();
      if (kind === "rarity") { const t = name.toLowerCase(); return c => ctx.rarityName(c.rareflag).toLowerCase().includes(t); }
      if (kind === "league") { const id = ctx.leagueIdByName ? ctx.leagueIdByName(name) : 0; return id ? (c => c.league === id) : () => false; }
      const id = ctx.clubIdByName ? ctx.clubIdByName(name) : 0;
      if (!id) return () => false;
      return set.menOrWomen ? (c => c.club === id || ctx.linkedTeam(c.club) === id) : (c => c.club === id);
    }
    if (set.req === "holo") return c => !!c.holo;
    if (set.req === "any") return () => true;
    if (set.req === "f" || /^f\d/.test(set.req)) return c => !!c.holo;
    if (set.req === "t" || /^t\d/.test(set.req)) return () => true;
    if (/^r\d/.test(set.req)) { // new rarity set: the rarities it shows, plus same-named variants
      const ids = set.req.split(",").map(x => parseInt(x.slice(1), 10));
      const names = ids.map(id => ctx.rarityName(id)).filter(Boolean);
      return c => ids.includes(c.rareflag) || (names.length > 0 && names.includes(ctx.rarityName(c.rareflag)));
    }
    const m = /^([cl])(\d+)/.exec(set.req);
    if (!m) return () => false;
    const id = +m[2];
    if (m[1] === "l") return c => c.league === id;
    if (set.menOrWomen) return c => c.club === id || ctx.linkedTeam(c.club) === id;
    return c => c.club === id;
  }

  const SNAPSHOT_DATE = "2026-12-11";
  // Hosted set list, kept current by a weekly scheduled task. The extension checks it on start
  // and falls back to the built-in list above if it can't be reached.
  const REMOTE_URL = "https://raw.githubusercontent.com/MMusa39/fc27-gallery-optimizer/main/catalog/catalog.json";
  function fromRemote(json) {
    if (!json || !Array.isArray(json.sets)) return null;
    const sets = json.sets.map(x => ({
      cat: String(x.cat || "Other"), id: x.id, name: String(x.name || ""), size: +x.size || 0, req: String(x.req || ""),
      grades: Array.isArray(x.grades) ? x.grades.map(Number) : [], sTokens: +x.sTokens || 0, menOrWomen: !!x.menOrWomen,
    })).filter(x => x.id !== undefined && x.name && x.size > 0 && x.grades.length === 5 && x.req);
    return sets.length >= 50 ? { sets, updated: json.updated || null, tags: Array.isArray(json.tags) ? json.tags : null } : null;
  }
  const api = { CATEGORIES, SETS: parse(), matcher, fromFutnext, fromRemote, REMOTE_URL, SNAPSHOT_DATE, GRADE_NAMES: ["D", "C", "B", "A", "S"] };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GalleryCatalog = api;
})(typeof window !== "undefined" ? window : globalThis);
