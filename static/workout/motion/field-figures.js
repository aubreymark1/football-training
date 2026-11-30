/* Articulated football technique, running mechanics and outdoor equipment.
   Foot keyframes: t | left shoe x,y,heading | right shoe x,y,heading | ball x,y.
   The active phase is also used as the poster when animation is disabled. */
const feet={};
function foot(id,poster,data,options=''){feet[id]={poster,frames:data.split('|').map(a=>a.trim().split(/\s+/).map(Number)),options};}
foot('inside-touches',40,'4 174 158 -12 306 157 12 211 144|24 182 155 -24 308 153 10 207 143|47 174 158 -8 300 150 24 273 139|58 173 157 -8 291 151 30 272 141|85 183 155 -23 309 157 8 208 143');
foot('sole-turn',55,'5 170 169 0 240 169 5 237 116|26 171 168 0 240 128 4 241 123|48 187 173 -10 239 190 -26 229 183|66 202 164 -57 254 183 -88 230 190|89 188 146 -95 228 178 -103 146 169','cone');
foot('v-pull-push',40,'6 215 177 -7 169 125 -16 162 111|24 213 180 -4 169 125 -19 165 119|49 214 185 -3 251 201 8 249 193|69 221 186 12 261 187 31 277 166|88 233 171 27 272 170 32 336 89','center');
foot('stepover-take-on',40,'6 186 183 -6 276 180 8 239 137|25 188 183 -7 243 115 -26 239 137|42 187 182 -8 205 113 -60 239 137|56 204 173 20 190 159 -43 241 138|75 223 158 -29 190 163 -30 226 126|90 208 150 -36 186 158 -22 158 91','cone');
foot('outside-instep-carry',53,'5 125 191 47 156 176 57 174 145|23 138 168 48 166 157 62 194 135|42 194 160 51 217 155 59 246 130|60 222 145 59 255 144 67 284 113|83 281 129 51 305 123 63 347 95','gate');
foot('outside-first-touch',59,'5 184 189 -4 244 184 13 229 53|35 184 184 -5 241 174 15 252 130|50 184 182 -5 242 169 21 259 143|69 194 178 11 255 160 43 282 134|88 212 162 24 285 146 52 351 104','gate');
foot('cruyff-turn',54,'6 206 157 2 266 181 13 246 132|25 202 147 3 283 154 43 245 132|44 200 145 -8 255 157 -40 237 148|59 202 145 -43 223 179 -80 202 180|76 204 149 -94 222 176 -113 158 188|91 174 161 -103 203 175 -119 132 190');
foot('sole-roll-across',42,'5 166 174 1 291 143 8 291 130|24 168 174 -4 283 138 1 282 132|50 171 182 -8 211 139 -13 210 134|66 168 184 -9 212 148 -12 202 135|88 161 162 6 270 165 8 206 134');
foot('inside-outside-same-foot',53,'5 170 180 -2 246 162 -18 222 132|25 177 173 0 239 157 -22 219 125|45 180 170 3 250 154 22 277 111|61 189 164 7 273 138 33 291 103|82 202 156 1 265 132 -22 245 96');
foot('inside-cut',47,'7 188 191 -6 286 160 12 275 122|29 190 178 -3 287 151 27 271 123|49 187 165 -16 265 151 -43 244 138|72 175 154 -46 243 161 -64 205 129|89 163 157 -55 205 151 -63 149 99','cone');
foot('outside-cut',53,'6 183 183 -4 235 167 8 244 128|33 182 173 -4 231 154 4 252 128|53 194 176 13 245 162 44 274 141|72 205 179 38 262 153 52 300 123|88 245 165 53 292 145 58 347 100','cone');
foot('l-turn-behind',57,'6 204 159 0 260 138 6 259 119|30 204 158 0 255 133 5 257 129|50 202 155 -9 252 197 -10 250 190|69 200 155 -25 224 201 -52 204 198|88 180 164 -82 211 188 -79 146 189');
foot('sole-v-turn',50,'6 164 128 -14 276 188 1 163 115|30 185 151 -11 271 187 -1 185 146|51 233 193 16 264 191 2 233 185|66 226 205 2 248 176 31 250 167|88 235 184 15 285 157 38 330 92','center');
foot('marseille-turn',52,'5 175 165 -3 254 142 3 254 121|24 186 169 -20 251 139 36 249 133|42 221 153 82 244 182 94 239 177|57 242 166 151 222 189 152 236 175|73 225 148 226 195 176 225 217 149|90 201 147 306 172 163 300 160 107','cone');
foot('scissors-double',51,'5 184 182 -6 278 179 10 239 143|22 193 125 34 278 179 10 239 143|34 249 113 62 279 179 9 239 143|44 274 160 34 257 161 -18 239 143|57 273 168 21 232 111 -40 239 143|69 269 167 18 188 143 -53 239 143|86 258 155 43 190 166 -29 299 104','cone');
foot('body-feint-drop',45,'6 186 184 -4 271 178 7 245 140|29 158 163 -38 271 178 -4 245 140|48 157 157 -45 260 165 9 245 140|67 181 165 5 265 159 35 284 126|89 235 149 42 291 142 54 343 94','cone');
foot('stop-go-sole',54,'6 150 180 36 193 157 41 222 138|28 171 171 40 232 137 43 234 129|46 192 154 47 234 134 43 231 132|61 179 161 33 226 143 39 231 132|78 202 147 37 236 143 53 270 112|90 241 135 47 273 123 51 322 84','gate');
foot('outside-foot-pass',51,'6 184 168 -1 271 182 -14 238 141|27 184 160 -4 288 169 -33 238 140|49 184 157 -4 258 154 -56 239 138|65 183 157 -4 267 145 14 291 110|87 185 161 -2 262 144 26 388 68','gate');
foot('backheel-layoff',54,'6 201 144 0 259 166 -2 247 131|27 205 143 -3 253 126 10 250 136|47 205 144 -4 250 126 9 250 154|62 209 144 -3 250 154 10 255 182|88 210 145 -4 253 169 8 269 240');
foot('across-body-first-touch',56,'7 198 170 -14 270 184 19 89 97|32 201 170 -22 266 180 21 184 129|48 206 183 -10 267 175 33 241 145|62 214 184 6 268 160 46 278 140|86 238 162 22 299 149 51 355 92','gate');
foot('inside-hook-receive',57,'7 193 158 -5 262 152 -4 312 226|32 192 159 -7 274 188 84 266 182|50 193 159 -15 253 183 125 243 185|67 192 160 -23 229 168 62 216 159|88 183 153 -37 237 158 25 163 111');
foot('tackle-poke',55,'5 173 194 16 196 170 33 270 132|30 176 192 15 203 169 38 256 139|52 182 186 24 223 158 48 247 134|65 188 186 27 234 156 53 279 116|87 185 191 20 218 166 36 339 89','defender');
foot('tackle-block',55,'6 163 186 13 211 162 33 337 101|28 172 184 15 220 155 64 287 124|52 181 179 23 240 158 81 264 142|61 183 180 26 240 158 85 263 143|86 181 177 22 238 156 67 296 174','defender');
foot('single-leg-clock-reach',55,'5 219 155 0 264 160 3 0 0|20 219 155 0 250 86 -6 0 0|31 219 155 0 263 160 0 0 0|48 219 155 0 163 206 -117 0 0|63 219 155 0 264 163 8 0 0|81 219 155 0 308 205 127 0 0|91 219 155 0 266 160 4 0 0','clock');
function shoeArt(T,dark,left){const {C,path,group}=T;const t=dark?C.ink:'#ebe7d6',l=dark?'#ede8d8':'#56695b';return group(path('M-8 29l1-17 13-1 1 17Z',C.ink,1.45,'#cbaa8e')+path('M-9 21l1-17 15-3 2 17q-6 7-18 3Z',C.ink,1.6,'#f2eddb')+path('M-7.8 17l15-1.8m-14.8-2 14.3-2',C.red,2.1)+path('M-8 9Q-13 0-12-14Q-12-28-6-32Q2-35 9-24Q15-13 11-3L8 12Q2 21-8 11Z',C.ink,1.85,t)+path('M-8-20q4-8 10-6M-6 3 7-9M-7-2 5-13M-8-7 3-17',l,1.55)+path('M-7 10q6 7 13-.5',l,1.3),`scale(${left?-1:1} 1)`);}
function footScene(key,animated,T){const data=feet[key],{frames,poster,options}=data,{C,path,place,ellipse,group,cone,ball,moving}=T;let out='';
 if(options==='gate')out+=cone(344,63,1.1)+cone(376,106,1.1);
 if(options==='center')out+=cone(246,99,1.2);if(options==='cone')out+=cone(245,77,1.15);
 if(options==='defender')out+=group(place(300,121,shoeArt(T,false,false),.87,-146)+place(334,155,shoeArt(T,true,true),.85,-137),'','opacity=".42"');
 if(options==='clock')out+=ellipse(233,154,86,75,'none')+path('M249 87Q248 119 250 153M245 166L177 199M260 166L295 197',C.line,1.7,'none','stroke-dasharray="4 6"');
 const route=frames.map(f=>`${f[7]} ${f[8]}`).join('L');if(options!=='clock')out+=path('M'+route,C.redLight,2.2,'none','stroke-dasharray="3 6" opacity=".75"');
 const L=frames.map(([t,x,y,a])=>[t,x,y,a]);const R=frames.map(f=>[f[0],f[4],f[5],f[6]]),B=frames.map(f=>[f[0],f[7],f[8]]),dur=3.85;
 out+=moving(group(shoeArt(T,false,true),'scale(1.17)'),L,animated,dur,poster);
 const right=moving(group(shoeArt(T,true,false),'scale(1.17)'),R,animated,dur,poster);const football=options==='clock'?'':moving(ball(1.62,animated,1.22),B,animated,dur,poster);
 return out+(/sole|marseille|l-turn|cruyff/.test(key)?football+right:right+football);
}
const basePoses={"stand":[[0,-105],[0,-83],[-2,-50],[5,-27],[11,-3],[-6,-28],[-11,-3],[10,-61],[9,-45],[-8,-63],[-5,-46]],"ready":[[9,-94],[4,-75],[-6,-49],[12,-28],[8,-3],[-12,-22],[-24,-3],[18,-62],[29,-66],[-2,-57],[14,-50]],"scoop":[[17,-67],[9,-55],[-12,-42],[13,-24],[12,-3],[-17,-17],[-29,-3],[27,-36],[39,-11],[15,-31],[34,-6]],"chest":[[5,-102],[1,-83],[-2,-52],[11,-28],[12,-3],[-11,-27],[-20,-3],[20,-58],[29,-76],[10,-66],[25,-81]],"roll":[[22,-78],[11,-66],[-8,-48],[20,-30],[30,-3],[-13,-25],[-40,-9],[35,-51],[45,-47],[19,-31],[43,-12]],"kick":[[-3,-102],[-1,-81],[0,-49],[27,-48],[46,-25],[-4,-27],[-1,-3],[15,-65],[30,-73],[-16,-63],[-31,-56]],"thigh":[[-1,-104],[0,-82],[0,-50],[28,-58],[31,-32],[-5,-29],[-2,-3],[15,-68],[23,-79],[-11,-63],[-2,-54]],"thigh-low":[[3,-100],[0,-80],[0,-50],[24,-44],[28,-17],[-7,-27],[-3,-3],[18,-65],[25,-72],[-12,-61],[-3,-53]],"jump-load":[[9,-80],[2,-65],[-15,-41],[13,-24],[7,-3],[2,-22],[-10,-3],[-12,-47],[-36,-43],[-17,-50],[-29,-53]],"jump-fly":[[4,-113],[0,-94],[0,-61],[28,-45],[43,-38],[12,-42],[21,-28],[18,-99],[32,-107],[17,-88],[30,-92]],"jump-land":[[13,-78],[4,-64],[-13,-42],[12,-27],[15,-3],[3,-24],[1,-3],[22,-63],[39,-73],[13,-56],[27,-63]],"straight":[[2,-107],[2,-87],[0,-52],[3,-28],[5,-2],[-6,-26],[-8,-3],[12,-66],[17,-63],[-6,-68],[-9,-56]],"pogo-up":[[2,-117],[2,-97],[0,-62],[5,-39],[6,-17],[-3,-37],[-5,-17],[13,-77],[18,-79],[-7,-77],[-4,-71]],"run":[[7,-105],[1,-85],[-3,-54],[20,-49],[15,-25],[-11,-27],[-36,-17],[20,-75],[24,-92],[-16,-65],[-30,-70]],"walk":[[3,-107],[0,-85],[-2,-52],[12,-30],[27,-4],[-14,-28],[-28,-5],[9,-65],[21,-57],[-11,-66],[-20,-56]],"climb-walk":[[11,-100],[5,-82],[-5,-51],[19,-42],[33,-18],[-14,-29],[-27,-3],[23,-64],[39,-70],[-9,-59],[-23,-56]],"rope":[[0,-108],[0,-86],[0,-53],[8,-28],[5,-7],[-6,-29],[-8,-7],[15,-67],[28,-66],[-15,-68],[-27,-67]]};
// Body points are head, shoulder, hip, near knee/ankle, far knee/ankle,
// near elbow/wrist and far elbow/wrist. Each phase shares the same path topology.
function pose(name,copy,patch={}){let a=basePoses[copy].map(p=>p.slice());Object.entries(patch).forEach(([i,v])=>a[+i]=v);basePoses[name]=a;}
function flipLimbs(name,src){const q=basePoses[src];pose(name,src,{3:q[5],4:q[6],5:q[3],6:q[4],7:q[9],8:q[10],9:q[7],10:q[8]});}
pose('stride','run',{0:[10,-108],1:[5,-87],2:[-4,-53],3:[23,-51],4:[33,-22],5:[-24,-33],6:[-44,-15],7:[25,-74],8:[31,-91],9:[-15,-67],10:[-29,-80]});
pose('contact','run',{0:[8,-101],1:[2,-81],2:[-3,-51],3:[15,-29],4:[22,-3],5:[-23,-32],6:[-36,-46],7:[17,-62],8:[29,-65],9:[-14,-71],10:[-22,-88]});
flipLimbs('stride2','stride');flipLimbs('contact2','contact');flipLimbs('walk2','walk');flipLimbs('kick2','kick');flipLimbs('thigh2','thigh');
pose('walkpass','walk',{0:[3,-105],1:[0,-83],2:[-2,-51],3:[-3,-27],4:[-3,-3],5:[14,-32],6:[4,-15],7:[10,-65],8:[10,-52],9:[-7,-64],10:[-5,-52]});flipLimbs('walkpass2','walkpass');
pose('march','walkpass',{3:[24,-53],4:[24,-28],5:[-4,-28],6:[-6,-3],7:[-18,-65],8:[-25,-75],9:[15,-67],10:[19,-84]});flipLimbs('march2','march');
pose('march-up','march',{0:[3,-113],1:[0,-92],2:[-2,-60],3:[24,-62],4:[24,-37],5:[-3,-39],6:[-4,-13]});flipLimbs('march-up2','march-up');
pose('ankle-step','straight',{3:[10,-31],4:[12,-4],5:[-8,-31],6:[-11,-9],7:[12,-69],8:[19,-70]});flipLimbs('ankle-step2','ankle-step');
pose('straight-leg','run',{3:[17,-34],4:[34,-16],5:[-13,-30],6:[-25,-7]});flipLimbs('straight-leg2','straight-leg');
pose('rearstep','run',{0:[-1,-104],1:[-3,-83],2:[0,-53],3:[3,-30],4:[-7,-6],5:[-16,-29],6:[-29,-13]});flipLimbs('rearstep2','rearstep');
pose('fall','straight',{0:[30,-100],1:[23,-82],2:[13,-51],3:[9,-28],4:[1,-2],5:[5,-27],6:[-5,-2]});
pose('pushground','ready',{0:[51,-48],1:[34,-48],2:[-12,-37],3:[-40,-21],4:[-63,-2],5:[-42,-21],6:[-64,-3],7:[43,-27],8:[44,-2],9:[36,-28],10:[35,-2]});
pose('kneein','pushground',{3:[14,-23],4:[-10,-6]});flipLimbs('kneein2','kneein');
pose('prone','pushground',{0:[46,-19],1:[29,-15],2:[-13,-10],3:[-40,-7],4:[-64,-3],5:[-43,-7],6:[-65,-3],7:[11,-5],8:[36,-2],9:[10,-6],10:[34,-2]});
pose('driveoff','run',{0:[29,-74],1:[20,-60],2:[-3,-43],3:[23,-36],4:[16,-10],5:[-28,-24],6:[-45,-3],7:[36,-51],8:[47,-65],9:[3,-39],10:[-15,-39]});
pose('pushleg','kick',{0:[6,-99],1:[2,-80],2:[-3,-48],3:[24,-40],4:[45,-5],5:[-4,-25],6:[-9,-3]});
pose('backswing','kick',{3:[-12,-28],4:[-34,-38],7:[11,-65],8:[26,-63],9:[-16,-70],10:[-25,-78]});
pose('follow-kick','kick',{0:[-7,-100],1:[-4,-80],2:[0,-48],3:[28,-54],4:[55,-56],5:[-4,-25],6:[-6,-3],7:[20,-64],8:[32,-54],9:[-24,-69],10:[-39,-71]});
pose('pull-leg','kick',{3:[22,-48],4:[24,-29],5:[-5,-25],6:[-10,-3]});
pose('chest-in','chest',{0:[-8,-100],1:[-6,-80],2:[0,-50],7:[13,-65],8:[27,-59],9:[-23,-65],10:[-32,-56]});
pose('wide-catch','ready',{0:[8,-99],1:[2,-79],2:[-4,-50],7:[22,-70],8:[40,-76],9:[17,-64],10:[35,-72]});
pose('high-reach','pogo-up',{0:[3,-111],1:[0,-91],2:[-3,-59],3:[12,-42],4:[11,-18],5:[-7,-36],6:[-14,-12],7:[15,-107],8:[19,-126],9:[3,-111],10:[15,-128]});
pose('reach-stand','straight',{7:[14,-100],8:[23,-117],9:[2,-104],10:[19,-119]});
pose('tip','high-reach',{7:[17,-111],8:[25,-133],9:[-1,-104],10:[7,-117]});
pose('secure','chest',{7:[18,-59],8:[21,-68],9:[16,-63],10:[23,-75]});
pose('basket','scoop',{0:[14,-67],1:[7,-56],2:[-7,-40],3:[10,-24],4:[11,-3],5:[-1,-23],6:[0,-3],7:[24,-32],8:[23,-8],9:[16,-31],10:[18,-8]});
pose('drop-side','scoop',{0:[30,-51],1:[17,-44],2:[-7,-30],3:[18,-18],4:[17,-2],5:[-29,-15],6:[-43,-3],7:[36,-32],8:[47,-17],9:[29,-30],10:[45,-17]});
pose('sideground','scoop',{0:[43,-28],1:[28,-24],2:[-4,-14],3:[16,-9],4:[34,-2],5:[-28,-9],6:[-49,-3],7:[47,-16],8:[59,-14],9:[43,-12],10:[57,-10]});
pose('parry','wide-catch',{0:[18,-92],1:[10,-75],2:[-8,-48],3:[11,-26],4:[15,-4],5:[-24,-26],6:[-35,-12],7:[30,-74],8:[47,-84],9:[29,-66],10:[46,-77]});
pose('blockfoot','ready',{0:[8,-77],1:[0,-61],2:[-8,-39],3:[19,-27],4:[43,-8],5:[-19,-19],6:[-27,-3],7:[20,-53],8:[28,-67],9:[-15,-42],10:[-28,-48]});
pose('underback','ready',{7:[-19,-55],8:[-39,-45],9:[18,-57],10:[30,-53]});
pose('windthrow','walk',{0:[2,-102],1:[-2,-82],2:[0,-52],3:[17,-30],4:[29,-3],5:[-15,-28],6:[-33,-3],7:[-23,-79],8:[-31,-99],9:[19,-74],10:[37,-73]});
pose('throwup','windthrow',{7:[10,-103],8:[29,-115],9:[15,-63],10:[26,-64]});pose('throwthrough','windthrow',{0:[14,-94],1:[9,-77],7:[31,-71],8:[47,-61],9:[-4,-59],10:[-14,-58]});
pose('throwin-set','straight',{7:[-12,-101],8:[-13,-119],9:[6,-103],10:[-4,-119]});pose('throwin-up','straight',{7:[11,-106],8:[17,-122],9:[4,-103],10:[14,-121]});pose('throwin-end','straight',{0:[8,-102],1:[5,-82],7:[25,-88],8:[45,-92],9:[22,-83],10:[42,-88]});
pose('rollstart','ready',{7:[-15,-54],8:[-31,-55],9:[16,-63],10:[26,-51]});pose('rollend','roll',{7:[30,-36],8:[47,-25],9:[9,-43],10:[4,-53]});
pose('jump-split','jump-land',{3:[18,-27],4:[34,-3],5:[-19,-24],6:[-32,-3]});pose('hop-land','jump-land',{3:[12,-26],4:[8,-3],5:[-4,-27],6:[-21,-18]});pose('hop-fly','jump-fly',{3:[8,-45],4:[-3,-27],5:[19,-51],6:[18,-29]});
pose('side','ready',{0:[1,-92],1:[0,-73],2:[1,-49],3:[21,-26],4:[28,-3],5:[-19,-25],6:[-24,-3],7:[19,-67],8:[27,-57],9:[-20,-66],10:[-28,-56]});
pose('side-narrow','side',{2:[3,-47],3:[13,-26],4:[13,-3],5:[-9,-25],6:[-8,-3]});pose('cross','side',{3:[-2,-28],4:[-21,-3],5:[7,-26],6:[16,-3]});
pose('bound','side',{0:[0,-104],1:[-1,-86],2:[-3,-59],3:[25,-50],4:[20,-27],5:[-16,-43],6:[-33,-27],7:[20,-77],8:[25,-87],9:[-17,-72],10:[-25,-57]});pose('boundland','side',{3:[20,-27],4:[20,-3],5:[-1,-26],6:[-19,-21]});flipLimbs('boundland2','boundland');
pose('rope-high','rope',{0:[0,-114],1:[0,-93],2:[0,-59],3:[8,-35],4:[5,-13],5:[-6,-35],6:[-8,-13],7:[15,-74],8:[29,-74],9:[-14,-73],10:[-28,-73]});
pose('climb0','ready',{0:[3,-96],1:[0,-78],2:[0,-50],3:[27,-47],4:[23,-24],5:[-17,-25],6:[-22,-3],7:[19,-93],8:[23,-109],9:[-20,-77],10:[-31,-87]});
pose('climb1','climb0',{7:[22,-84],8:[41,-92]});pose('climb2','climb1',{3:[19,-37],4:[40,-20],5:[-13,-29],6:[-4,-14],9:[-13,-90],10:[4,-104]});
pose('floatrun','march',{0:[5,-111],1:[1,-90],2:[0,-57],3:[21,-55],4:[17,-29],5:[-9,-35],6:[-22,-23],7:[21,-74],8:[27,-90]});flipLimbs('floatrun2','floatrun');
pose('crawl-swim','ready',{0:[51,-38],1:[34,-38],2:[-10,-36],3:[-36,-31],4:[-64,-33],5:[-36,-37],6:[-62,-46],7:[46,-56],8:[70,-48],9:[49,-33],10:[72,-37]});pose('crawl-pull','crawl-swim',{7:[47,-25],8:[30,-11],9:[55,-46],10:[77,-37],3:[-37,-38],4:[-62,-44],5:[-38,-32],6:[-62,-25]});flipLimbs('crawl-swim2','crawl-swim');flipLimbs('crawl-pull2','crawl-pull');
pose('back-swim','crawl-swim',{0:[53,-44],7:[40,-60],8:[38,-83],9:[19,-21],10:[0,-26]});pose('back-entry','back-swim',{7:[56,-56],8:[75,-40],9:[29,-18],10:[11,-13],4:[-65,-41],6:[-62,-24]});flipLimbs('back-swim2','back-swim');flipLimbs('back-entry2','back-entry');
pose('breast-glide','crawl-swim',{7:[54,-40],8:[76,-40],9:[54,-37],10:[75,-37],3:[-37,-35],4:[-64,-36],5:[-37,-37],6:[-64,-38]});pose('breast-pull','breast-glide',{0:[46,-52],1:[32,-44],3:[-24,-21],4:[-11,-9],5:[-32,-20],6:[-20,-6],7:[39,-24],8:[46,-22],9:[32,-23],10:[42,-20]});pose('breast-kick','breast-glide',{3:[-31,-24],4:[-52,-12],5:[-35,-43],6:[-55,-49],7:[44,-32],8:[61,-36]});
const bodies={};
function body(id,env,scale,poster,phases,ball='',gear='',dur=3.8){bodies[id]={env,scale,poster,gear,dur,action:phases.split('|').map(p=>{const [t,name,x,y]=p.trim().split(/\s+/);return [+t,name,+x,+y];}),dot:ball?ball.split('|').map(p=>p.trim().split(/\s+/)):[]};}
body('juggling','pitch',1.52,32,'5 ready 228 228|24 kick 227 228|45 ready 228 228|66 kick2 229 228|88 ready 229 228','5 267 148|24 @4 10 -11|39 269 125|53 286 157|66 @6 10 -11|79 267 119|91 262 158');
body('thigh-cushion','pitch',1.52,40,'5 ready 214 230|30 thigh 214 230|44 thigh 213 230|65 thigh-low 211 230|87 ready 213 230','5 328 57|27 281 91|42 @3 4 -12|60 @3 9 -9|80 277 181|90 283 218');
body('settle-bouncing-ball','pitch',1.56,67,'5 ready 265 229|35 ready 263 229|58 pull-leg 259 229|75 pushleg 259 229|89 ready 267 229','5 85 78|26 153 216|42 209 137|56 252 149|73 @4 10 -6|89 310 218');
body('chest-control','pitch',1.56,45,'5 ready 211 232|29 chest 212 232|43 chest-in 214 232|66 ready 215 232|87 ready 224 232','5 346 72|27 273 98|43 @1 15 6|62 246 160|82 261 213|90 275 217');
body('keeper-low-scoop','goal',1.49,62,'5 ready 232 230|28 ready 236 230|53 scoop 238 230|67 scoop 237 230|88 secure 232 230','5 411 218|33 347 218|57 @8 3 -3|68 @8 4 -6|88 @8 -1 -7','gloves');
body('keeper-chest-catch','goal',1.53,56,'5 ready 220 231|31 wide-catch 218 231|54 chest 217 231|76 secure 216 231|90 secure 216 231','5 394 116|30 320 112|43 @8 5 -5|55 @8 1 -5|76 @8 -2 -5|90 @8 -2 -5','gloves');
body('keeper-underarm-roll','pitch',1.48,56,'5 rollstart 172 231|27 rollstart 172 231|49 roll 186 231|67 rollend 195 231|88 ready 196 231','5 @8 -2 -3|26 @8 -2 -3|48 @10 3 0|56 267 214|86 391 216','gloves gate');
body('touchline-throw','side',1.43,43,'5 throwin-set 177 235|24 throwin-set 177 235|43 throwin-up 177 235|62 throwin-end 178 235|85 ready 178 235','5 @8 5 -8|24 @8 5 -8|42 @8 5 -8|59 @8 11 -4|72 313 82|92 398 111');
body('keeper-overarm-throw','pitch',1.44,38,'5 ready 173 233|24 windthrow 172 233|43 throwup 179 233|58 throwthrough 193 233|83 ready 201 233','6 @8 6 -4|24 @8 0 -7|42 @8 3 -8|55 266 83|74 342 75|89 402 102','gloves');
body('bounce-lift-catch','pitch',1.49,47,'5 ready 221 229|29 pushleg 215 229|46 kick 218 229|70 pull-leg 217 229|87 ready 223 229','5 274 161|23 273 215|36 @4 6 -10|53 280 125|69 @4 11 -10|87 295 215');
body('lace-juggle-low','pitch',1.53,51,'5 ready 208 230|18 kick 209 230|38 pushleg 211 230|56 follow-kick 212 230|76 ready 212 230|89 kick 212 230','5 266 156|18 @4 9 -10|29 274 159|39 @4 4 -11|55 @4 9 -10|69 285 83|79 287 116|89 @4 10 -12');
body('thigh-foot-juggle','pitch',1.5,62,'5 ready 213 231|27 thigh 217 231|42 ready 219 231|62 kick 220 231|86 thigh2 224 231','5 283 93|27 @3 3 -12|41 279 108|61 @4 9 -13|75 284 110|86 @5 4 -12');
body('one-touch-cushion','pitch',1.49,48,'5 ready 219 231|30 pull-leg 217 231|48 kick 220 231|67 thigh-low 222 231|87 ready 220 231','5 384 106|29 318 134|48 @4 9 -10|68 319 145|89 389 120');
body('half-volley-pass','pitch',1.45,59,'5 ready 193 232|31 backswing 197 232|56 pushleg 202 232|72 follow-kick 205 232|88 ready 205 232','5 355 116|38 280 220|52 264 196|57 @4 9 -12|72 334 169|89 414 155','gate');
body('inside-foot-aerial-control','pitch',1.52,53,'5 ready 215 232|37 kick 216 232|52 pull-leg 216 232|68 thigh-low 218 232|89 ready 222 232','5 350 62|28 307 110|43 @4 12 -12|58 @4 8 -10|77 274 193|90 281 218');
body('laces-aerial-control','pitch',1.52,55,'5 ready 213 231|32 kick 214 231|48 kick 214 231|65 pushleg 218 231|86 ready 219 231','5 292 54|30 289 126|48 @4 7 -13|65 @4 7 -11|84 293 217');
body('half-volley-finish','net',1.43,57,'5 ready 149 233|28 backswing 160 233|53 pushleg 175 233|72 follow-kick 181 233|89 ready 187 233','5 280 98|35 247 220|49 235 197|56 @4 7 -12|72 311 156|89 397 126');
body('inside-volley-finish','net',1.45,55,'5 ready 174 232|30 backswing 177 232|53 kick 183 232|71 follow-kick 188 232|87 ready 190 232','5 301 85|28 271 133|53 @4 9 -10|70 321 156|88 405 145');
body('chip-finish','net',1.42,51,'5 ready 151 232|28 backswing 156 232|49 pushleg 166 232|66 kick 172 232|87 ready 174 232','5 239 218|40 237 218|50 @4 9 -9|63 273 151|72 314 122|81 352 126|91 393 148','bar');
body('keeper-scoop-basket','goal',1.52,58,'5 side-narrow 218 231|30 ready 222 231|53 basket 226 231|69 basket 225 231|88 secure 221 231','5 403 218|31 322 218|55 @8 2 -7|68 @8 1 -6|88 @8 -1 -6','gloves');
body('keeper-high-catch','goal',1.43,49,'5 ready 216 238|24 jump-load 217 238|47 high-reach 222 225|64 reach-stand 225 235|85 secure 226 238','5 343 62|25 298 53|47 @8 -2 -7|63 @8 -1 -6|85 @8 0 -6','gloves');
body('keeper-collapse-save','goal',1.43,68,'5 ready 207 233|28 scoop 217 233|51 drop-side 231 233|71 sideground 243 233|88 sideground 244 233','5 403 215|35 331 213|57 @8 7 -3|72 @8 5 -3|88 @8 5 -3','gloves');
body('keeper-parry-wide','goal',1.43,52,'5 ready 207 231|31 wide-catch 217 231|53 parry 228 226|71 side 235 231|89 ready 236 231','5 385 87|30 321 100|54 @8 5 -1|65 335 101|88 425 121','gloves');
body('keeper-tip-over','goal',1.35,52,'5 ready 210 239|29 jump-load 212 239|53 tip 224 225|71 reach-stand 225 236|86 ready 227 239','5 357 99|30 310 65|53 @8 3 -4|68 281 37|87 334 20','gloves');
body('keeper-cross-claim','goal',1.42,60,'5 side 149 239|25 side-narrow 181 239|40 jump-load 206 239|58 high-reach 227 226|75 reach-stand 241 239|90 secure 242 239','5 397 109|27 353 78|42 305 62|58 @8 1 -7|75 @8 0 -6|90 @8 0 -6','gloves');
body('keeper-bounce-catch','goal',1.5,67,'5 ready 214 234|34 ready 219 234|59 wide-catch 225 234|72 chest 222 234|90 secure 222 234','5 388 103|33 321 220|49 299 161|61 @8 2 -4|72 @8 0 -6|90 @8 -1 -6','gloves');
body('keeper-side-volley','pitch',1.44,58,'5 chest 180 232|27 wide-catch 180 232|44 backswing 185 232|59 kick 193 232|72 follow-kick 196 232|89 ready 199 232','5 @8 -3 -3|27 @8 8 0|43 244 158|59 @4 9 -11|72 316 127|91 408 91','gloves');
body('keeper-underarm-throw','pitch',1.47,50,'5 rollstart 164 234|24 underback 168 234|39 underback 175 234|55 rollend 185 234|73 throwthrough 193 234|88 ready 197 234','5 @8 -1 -3|24 @8 -1 -4|40 @8 1 -5|56 @8 5 -5|68 298 142|79 346 140|91 398 160','gloves receiver');
body('keeper-foot-block','goal',1.48,54,'5 side 209 231|28 ready 220 231|52 blockfoot 229 231|68 blockfoot 234 231|86 side 235 231','5 402 218|32 346 217|53 @4 10 -4|69 336 206|90 397 184','gloves');
body('broad-jump-stick','track',1.40,49,'5 straight 108 232|24 jump-load 110 232|49 jump-fly 225 207|68 jump-land 327 232|88 jump-land 328 232','','land');
body('lateral-bound-stick','track',1.43,49,'5 boundland2 141 233|26 side 150 233|48 bound 226 209|66 boundland 318 233|87 boundland 319 233','','sidepads');
body('ankle-pogo','track',1.53,47,'5 straight 236 232|27 pogo-up 236 227|46 straight 236 232|67 pogo-up 236 226|88 straight 236 232','','',1.75);
body('skip-rope','plain',1.5,25,'2 rope 236 233|25 rope-high 236 227|48 rope 236 233|71 rope-high 236 227|94 rope 236 233','','rope',1.66);
body('split-step-reaction','pitch',1.43,51,'5 side 151 231|22 bound 154 218|39 side-narrow 157 231|54 driveoff 183 231|73 stride 246 229|90 contact 302 231','','markers');
body('prone-start','pitch',1.42,41,'4 prone 118 232|25 pushground 122 232|39 kneein 137 232|53 driveoff 167 232|71 stride 228 231|89 contact2 302 232','','markers');
body('falling-start','track',1.43,40,'4 straight 125 232|25 fall 126 232|43 driveoff 158 232|60 contact 191 232|75 stride2 247 232|89 contact2 301 232','','markerline');
body('lateral-crossover-start','pitch',1.41,50,'6 side 124 232|25 side-narrow 138 232|43 cross 161 232|60 driveoff 198 232|78 stride 268 230|91 contact 315 232','','markerline');
body('backpedal-to-sprint','pitch',1.45,48,'5 rearstep 226 232|20 rearstep2 194 232|34 rearstep 158 232|49 side 147 232|62 driveoff 178 232|78 stride 233 230|91 contact2 304 232','','markers');
body('split-stagger-land','track',1.52,68,'5 straight 203 233|24 jump-load 202 233|45 jump-fly 232 215|66 jump-split 251 233|88 jump-split 251 233','','land');
body('snap-down','track',1.62,56,'5 straight 230 233|29 pogo-up 230 238|48 jump-land 228 233|70 jump-land 228 233|90 straight 230 233','','');
body('single-leg-hop-stick','track',1.48,61,'5 hop-land 150 233|27 hop-land 155 233|46 hop-fly 217 214|64 hop-land 276 233|88 hop-land 276 233','','land');
body('lateral-line-hop','track',1.46,45,'5 side-narrow 193 232|22 bound 225 216|36 side-narrow 268 232|52 bound 241 217|66 side-narrow 199 232|80 bound 229 216|93 side-narrow 270 232','','hopline',2.1);
body('quarter-turn-hop','track',1.46,63,'5 straight 201 232|22 jump-load 200 232|43 hop-fly 222 214|62 side 233 232|87 side 233 232','','angle');
body('box-jump-step-down','plain',1.35,58,'5 ready 119 235|22 jump-load 123 235|41 jump-fly 205 184|55 jump-land 257 191|69 straight 261 191|80 climb-walk 306 210|91 walk 333 235','','box');
body('mini-hurdle-lateral','track',1.36,47,'5 side 104 233|20 march-up 143 220|35 side-narrow 179 233|48 march-up2 215 219|60 side-narrow 258 233|75 march-up 294 218|90 side 336 233','','hurdles');
body('keeper-set-shuffle','goal',1.43,73,'5 side 144 233|24 side-narrow 185 233|42 side 231 233|57 bound 254 224|73 side 268 233|90 side 268 233','','gloves markers');
body('mountain-climber','plain',1.75,49,'6 kneein 243 218|28 pushground 243 218|49 kneein2 243 218|71 pushground 243 218|92 kneein 243 218','','',1.6);
const gaitRun=['contact','stride','contact2','stride2'];const gaitWalk=['walk','walkpass','walk2','walkpass2'];
function gait(id,environment,cycles,poses,route,dur,gear='',s=1.38){
 let rows=[];const routeLength=route.length-1,n=cycles*poses.length;
 for(let i=0;i<=n;i++){const p=i/n,seg=Math.min(routeLength-1,Math.floor(p*routeLength)),f=p*routeLength-seg;const a=route[seg],b=route[seg+1];rows.push([4+Math.round(91*p*10)/10,poses[i%poses.length],Math.round((1-f)*a[0]+f*b[0]),Math.round((1-f)*a[1]+f*b[1])].join(' '));}
 body(id,environment,s,4+91/n,rows.join('|'),'',gear,dur);
}
gait('acceleration','track',2,['driveoff','stride','contact2','stride2'],[[108,233],[174,232],[323,231]],3.3,'markerline');
gait('a-march','track',2,['march','walkpass','march2','walkpass2'],[[139,232],[297,232]],3.1,'markerline',1.53);
gait('a-skip','track',2,['march','march-up','walkpass','march2','march-up2','walkpass2'],[[111,233],[306,231]],2.85,'markers',1.43);
gait('ankling-run','track',3,['ankle-step','straight','ankle-step2','straight'],[[151,232],[298,232]],2.6,'markerline',1.5);
gait('straight-leg-drill','track',2,['straight-leg','ankle-step','straight-leg2','ankle-step2'],[[120,233],[310,231]],2.85,'markers',1.43);
gait('lateral-carioca','pitch',2,['side','cross','side','side-narrow'],[[108,233],[324,231]],3.2,'markerline',1.48);
gait('skipping-bounds','track',2,['hop-land','hop-fly','hop-land','march-up2'],[[99,233],[210,231],[331,229]],3.25,'marks',1.38);
gait('easy-run','park',2,gaitRun,[[137,232],[290,231]],3.65,'',1.41);
gait('steady-distance','track',2,gaitRun,[[96,232],[322,232]],3.35,'dist',1.4);
gait('brisk-walk','park',2,gaitWalk,[[137,233],[300,232]],3.5,'',1.43);
gait('hike','ridge',2,['climb-walk','walkpass','walk2','walkpass2'],[[126,241],[218,228],[310,212]],4.4,'pack',1.37);
gait('nordic-walk','park',2,gaitWalk,[[132,231],[213,231],[302,231]],4,'poles',1.43);
gait('sand-walk','sand',2,gaitWalk,[[130,230],[310,232]],4.2,'',1.43);
gait('trail-downhill-step','descent',2,gaitWalk,[[119,203],[206,217],[297,231]],4.3,'pack',1.41);
body('run-interval','track',1.35,27,'5 contact 94 232|15 stride2 132 231|26 contact2 176 232|36 stride 221 230|47 contact 265 232|60 walk 278 232|75 walkpass 289 232|90 walk2 308 232','','splitmark',3.6);
body('track-tempo-interval','track',1.35,36,'5 contact 85 232|17 stride2 135 230|29 contact2 180 232|41 stride 225 231|53 contact 270 232|67 run 292 232|79 contact2 315 232|91 run 334 232','','splitmark',3.95);
body('trail-run-walk','ridge',1.34,43,'5 contact 98 243|19 stride2 142 238|33 contact2 185 233|46 stride 224 228|59 walk 245 223|73 walkpass 264 220|90 climb-walk 292 214','','pack',4.2);
body('hill-walk-repeats','ridge',1.34,54,'5 climb-walk 118 242|18 walkpass 160 236|32 climb-walk 202 228|46 walkpass2 244 222|58 climb-walk 281 217|70 side 283 217|82 walk-left 259 221|94 walk2-left 228 226','','pack hillturn',4.3);
body('hill-short-repeat','ridge',1.34,33,'5 driveoff 110 242|17 stride 159 236|29 contact2 202 228|42 stride2 255 219|55 contact 291 213|67 side 291 213|79 walk-left 266 219|93 walk2-left 235 224','','hillturn',3.9);
body('walk-jog-return','lights',1.34,61,'6 walk 100 232|19 walkpass 125 232|31 walk2 152 232|44 walkpass 174 232|56 contact 199 232|68 stride2 242 232|81 contact2 286 232|92 stride 329 231','','',4.15);
body('stair-walk','stairs',1.28,47,'5 walk 100 239|19 climb-walk 139 231|32 walkpass 169 220|45 climb-walk 200 209|57 walkpass2 233 198|70 side 247 198|83 walk-left 216 209|94 walk2-left 186 220','','pack',4.25);
pose('map','walkpass',{0:[13,-104],1:[1,-83],7:[12,-61],8:[32,-69],9:[5,-63],10:[21,-71]});
body('park-orienteering','fork',1.39,57,'5 walk 136 233|24 walkpass 177 232|43 map 201 231|60 map 201 231|74 walk 225 231|91 walk2 261 230','','map pack',4.1);
body('group-pace-run','track',1.15,39,'5 contact 171 224|23 stride2 198 223|43 contact2 224 225|61 stride 241 229|78 contact 250 233|92 stride2 266 233','','team',3.9);
body('climbing','wall',1.38,55,'5 climb0 161 232|24 climb1 161 232|42 climb2 181 226|60 climb0 200 224|76 climb1 200 224|92 climb2 220 218','','holds',4.4);
body('pool-freestyle','water',1.63,21,'5 crawl-swim 163 202|26 crawl-pull 180 202|49 crawl-swim2 206 202|72 crawl-pull2 232 202|92 crawl-swim 257 202','','swim',2.75);
body('swim-backstroke','water',1.64,26,'5 back-swim 167 204|26 back-entry 191 204|49 back-swim2 213 204|72 back-entry2 236 204|92 back-swim 260 204','','swim back',2.95);
body('swim-breaststroke','water',1.59,39,'5 breast-glide 162 205|31 breast-pull 182 205|52 breast-kick 203 204|71 breast-glide 236 205|92 breast-glide 262 205','','swim',3.0);
body('pool-deepwater-run','deep',1.41,26,'5 floatrun 228 249|27 floatrun2 231 247|49 floatrun 233 249|73 floatrun2 235 247|94 floatrun 238 249','','belt',2.8);
function mid(a,b,k=.5){return [a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k];}
function world(config){return config.action.map(([t,n,x,y])=>{const flipped=n.endsWith('-left');const pp=basePoses[flipped?n.slice(0,-5):n];return [t,...pp.flatMap(p=>[x+(flipped?-1:1)*p[0]*config.scale,y+p[1]*config.scale])];});}
function point(f,i){return [f[1+i*2],f[2+i*2]];}
function timesFor(T,frames,poster,live){const closed=T.close(frames);return {t:T.keyTimes(closed),frames:closed,selected:live?closed[0]:T.sample(closed,poster)};}
function pen(T,state,live,dur,draw,fill,stroke='none',sw=1,extra=''){
 const d=draw(state.selected);const motion=live?T.animate('d',state.frames.map(draw),state.t,dur):'';return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${extra}>${motion}</path>`;
}
function tube(T,a,b,ra,rb){const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1,n=[-dy/len,dx/len],aL=[a[0]+ra*n[0],a[1]+ra*n[1]],aR=[a[0]-ra*n[0],a[1]-ra*n[1]],bL=[b[0]+rb*n[0],b[1]+rb*n[1]],bR=[b[0]-rb*n[0],b[1]-rb*n[1]];return `M${T.fmt(aL)}L${T.fmt(bL)}Q${T.fmt([b[0]+rb*dx/len,b[1]+rb*dy/len])} ${T.fmt(bR)}L${T.fmt(aR)}Q${T.fmt([a[0]-ra*dx/len,a[1]-ra*dy/len])} ${T.fmt(aL)}Z`;}
function anchored(T,frames,i,x,y){return frames.map(f=>[f[0],f[1+i*2]+x,f[2+i*2]+y]);}
function figure(T,frames,scale,live,dur,poster,opts={}){
 const {C,path,group,place,circle}=T;const st=timesFor(T,frames,poster,live);const stroke=scale*.95;const skin=opts.water?'#c5a88a':C.warm,far='#b09279',sock=opts.water?skin:'#edeadd';
 const penD=(fn,fill,str='none',sw=1,ex='')=>pen(T,st,live,dur,fn,fill,str,sw,ex);
 const member=(i,j,sz,end,col,from=0,to=1)=>penD(f=>{const a=point(f,i),b=point(f,j);return tube(T,mid(a,b,from),mid(a,b,to),sz*scale,end*scale);},col,C.ink,stroke);
 const joint=(i,art)=>T.moving(art,anchored(T,st.frames,i,0,0),live,dur,poster);
 function leg(ki,ai,near){let inn='';const col=near?skin:far;
  inn+=member(2,ki,6.6,4.7,col,.18,1)+member(2,ki,7.4,6.6,near?'#354540':'#56645b',0,.53)+member(ki,ai,4.35,2.7,col);
  if(!opts.water)inn+=member(ki,ai,3.9,3.05,near?sock:'#d3d7c7',.37,.97)+member(ki,ai,3.9,3.85,near?C.red:'#8e6961',.43,.49);
  let foot=opts.water?path('M-3 -1Q0 -2 5 -1L11 1Q10 4 1 3L-3 2Z',C.ink,.85,col):path('M-4 -3Q-1 -4 2 -2L9 .2Q14 1 12 3L3 4H-4Q-6 2 -4 -3Z',C.ink,1,C.ink)+path('M-2 2.2L10 2.1','#cad2bf',.8);
  if(opts.skates){foot+=path('M-4 4H12l-1 2H-3Z',C.ink,.8,C.green)+[-2,2.4,6.8,11].map(x=>circle(x,6.8,1.9,'#c9ac8a',C.ink,.7)).join('');inn+=joint(ki,circle(0,0,4.5*scale,'#52645a',C.ink,1));}return inn+joint(ai,group(foot,`scale(${scale})`));
 }
 function arm(e,w,near){const col=near?skin:far;const glove=opts.gloves?path('M-3 -3Q2 -5 4 -3L7 -2L7 1L4 4L-1 4L-4 2Z',C.ink,1.1,'#e5e7d5')+path('M-.4 -1.5L4 -1.5',C.green,.9):circle(0,0,2.8,col,C.ink,.8);
  return member(1,e,4.25,3.15,col)+member(e,w,3.2,2.2,col)+joint(w,group(glove,`scale(${scale})`));
 }
 const jersey=opts.kit||(opts.gloves?C.green:C.red);const cur=f=>{const h=point(f,2),s=point(f,1);return tube(T,s,h,8.25*scale,9.15*scale);};
 let shirt=penD(cur,jersey,C.ink,1.25*scale)+member(1,7,5.15,5.15,jersey,-.01,.30)+member(1,7,5.05,4.85,opts.water?jersey:'#e5d5bb',.28,.34);
 shirt+=penD(f=>{let a=point(f,1),b=point(f,2),x=mid(a,b,.72),y=mid(a,b,.89);return `M${T.fmt([x[0]-2*scale,x[1]])}L${T.fmt([y[0]-2.1*scale,y[1]])}`;},'none','#e1baa6',scale,'opacity=".74"');
 const face=path('M-6.8 0Q-7.2 -9.8 0 -11Q7 -11.6 9 -4L12.3 -.5L10.4 1.9Q9.9 9 4.2 9.8L-2.8 7.8Q-6.5 5.4 -6.8 0Z',C.ink,1.2,skin)+path(opts.water?'M-7 2Q-10-6-6-12Q0-17 7-12L10-6Q5-8 1-5L-4 0Z':'M-6 3Q-11-1-9-9Q-7-14-3-13Q2-17 7-13Q10-12 10-8Q5-8 1-5L-3-1L-4 3Z',C.ink,.7,opts.water?C.red:C.ink)+path('M6.8 -.6l1 .1',C.ink,1.05);
 const directions=opts.facing;let faceArt=group(face,`scale(${scale})`);if(directions){const ff=T.close(directions),d=live?ff[0][1]:T.sample(ff,poster)[1];faceArt=group((live?T.animate('transform',ff.map(f=>(f[1]+' 1')),T.keyTimes(ff),dur,'scale'):'')+faceArt,`scale(${d} 1)`);}let head=joint(0,faceArt);
 if(opts.back)head=joint(0,group(face,`rotate(-76) scale(${scale})`));
 if(opts.helmet)head+=joint(0,group(path('M-9.7-3Q-11-15 0-16Q11-17 14-6L6-7L-6-2Z',C.ink,1.15,'#586a60')+path('M-6-8l4-5m2 5 4-4',C.white,1.2),`scale(${scale})`));
 const torsoBag=opts.pack?penD(f=>{let a=point(f,1),b=point(f,2);return tube(T,[a[0]-8*scale,a[1]+5*scale],[b[0]-8*scale,b[1]-5*scale],6*scale,5*scale);},'#84937c',C.ink,stroke):'';
 const belt=opts.belt?penD(f=>{const h=point(f,2),s=point(f,1);return tube(T,mid(h,s,.09),mid(h,s,.32),10.3*scale,10.2*scale);},'#bc8c54',C.ink,stroke):'';
 return leg(5,6,false)+arm(9,10,false)+leg(3,4,true)+member(1,0,4.5,4.2,skin,0,.64)+shirt+torsoBag+belt+arm(7,8,true)+head;
}
function evergreen(T,x,y,s){return T.place(x,y,T.path('M0 -44L-12 -24H-7L-16 -8H-8L-19 3H18L8 -8H16L6 -24H13Z','#8ea494',1.0,'#c4d2be')+T.line(0,-22,0,8,'#8eaa94',1.4),s);}
function terrain(T,env,gear=''){
 const {C,path,ellipse,rect,line,ground,cone,group}=T;let v='';
 if(env==='goal'){v+=path('M61 229V72H423v157M68 226V81H416v145',C.green,2.0);for(let x=88;x<422;x+=29)v+=line(x,82,x,226,C.faint,.85);for(let y=105;y<230;y+=24)v+=line(70,y,414,y,C.faint,.82);}
 if(env==='net'){v+=path('M346 232V106H423v126M352 230V113H417v117',C.green,1.9);for(let x=366;x<420;x+=16)v+=line(x,113,x,229,C.faint,.95);for(let y=129;y<230;y+=17)v+=line(353,y,417,y,C.faint,.95);}
 if(env==='water'||env==='deep'){
  const y=env==='deep'?138:151;v+=rect(22,y,436,100,'#dce9e6','none',1,4)+path(`M25 ${y}q20-4 35 0t35 0t35 0t35 0t35 0t35 0t35 0t35 0t35 0t35 0t35 0t35 0`, '#8faeaa',1.4);
  if(env==='water'){v+=line(24,119,458,119,'#9eaaa2',1.5);for(let j=0;j<20;j++)v+=rect(31+22*j,116,9,5,j%3===0?'#aa626a':'#c8d4ca','none',0,1.5);}
  return v;
 }
 if(['ridge','descent','sand','park','fork','lights'].includes(env)){
  if(env==='sand'){v+=path('M26 166Q73 147 132 160T240 157T376 161T450 151','#a2bcb3',1.7)+path('M27 178Q95 166 177 177T318 174T449 169','#bed0c3',1.25)+path('M23 224Q136 220 239 227T457 226L457 253H23Z','none',0,'#e8e0c8');for(let i=0;i<18;i++)v+=path(`M${38+22*i} ${235+(i%3)*3}l4 -1`,'#c3b793',1.05);}
  else{v+=path('M25 177Q82 158 135 172Q191 184 251 159T357 157Q391 160 454 141', '#b2c4b0',1.4);if(env!=='lights')v+=evergreen(T,65,184,.70)+evergreen(T,84,183,.48)+evergreen(T,386,160,.72)+evergreen(T,406,160,.50);}
 }
 if(env==='ridge'||env==='descent'){const d=env==='ridge'?'M24 256L454 184':'M24 189L454 260';v+=path(d+'V258H24Z','none',0,'#e2e7d6')+path(d,C.line,1.7);}
 else if(env==='stairs'){v+=path('M30 243H123V233H154V222H185V211H216V200H247V189H278V178H309V167H340V156H374V145H450V251H30Z',C.line,1.6,'#e0e5d9');}
 else if(env==='wall'){v+=rect(63,32,353,215,'#e3e5d9','#bdc7b9',1.3,2);for(let x=90;x<415;x+=42)for(let y=52;y<238;y+=38)v+=T.circle(x,y,1.15,'#b8c1ae');}
 else if(env==='track'){v+=path('M26 234Q101 231 201 232H456V253H26Z','none',0,'#e6dfd2')+path('M26 233H452M27 247H453',C.line,1.35);}
 else if(env!=='sand'){v+=ground(233);}
 if(env==='fork')v+=path('M55 239Q146 217 230 219T389 172M217 220Q295 216 392 228','#b7b3a0',1.6);
 if(env==='lights'){for(const x of [85,348])v+=path(`M${x} 221v-84q0-8 10-8h10`,C.line,2.2)+rect(x+14,128,12,3,'#9ba997','none',0,1);}
 if(env==='side')v+=path('M40 244L433 212M41 247L433 216',C.green,1.3);
 if(gear.includes('gate'))v+=cone(371,204,.95)+cone(409,221,.92);
 if(gear.includes('bar'))v+=path('M301 228v-49m37 49v-49m-37 2h37',C.green,2.0);
 if(gear.includes('box'))v+=rect(221,191,76,44,'#d9ded2',C.ink,1.75,1)+path('M221 191l7-6h72l-3 6M297 191l3-6v43l-3 6',C.green,1.15);
 if(gear.includes('hurdles'))for(const x of [146,220,294])v+=path(`M${x-9} 234v-23h18v23`,C.green,2.8)+line(x-8,211,x+8,211,C.red,2.2);
 if(gear.includes('sidepads'))v+=ellipse(145,234,31,4,'#cbd7c6')+ellipse(314,234,31,4,'#cbd7c6');
 if(gear.includes('land'))v+=path('M106 241h25m112 0h93',C.green,1.6,'none','stroke-dasharray="4 3"');
 if(gear.includes('angle'))v+=path('M210 239h48v-23m-22 23v-13h15',C.redLight,1.55);
 if(gear.includes('hopline'))v+=path('M209 252l57-53',C.red,2.4);
 if(gear.includes('markerline'))v+=path('M78 246l32-36m213 36 31-36',C.line,1.6);
 if(gear.includes('markers'))v+=cone(100,236,.9)+cone(351,229,.94);
 if(gear.includes('splitmark'))v+=cone(248,233,1.03)+cone(267,213,.69);
 if(gear.includes('dist'))v+=path('M98 247v-6m41 6v-6m41 6v-6m41 6v-6m41 6v-6m41 6v-6m41 6v-6',C.green,1.3);
 if(gear.includes('hillturn'))v+=cone(301,212,.86);
 return v;
}
function ballFrames(T,frame,balls){return balls.map(([t,x,y,z])=>{t=+t;if(x.startsWith('@')){const p=point(T.sample(frame,t),+x.slice(1));return [t,p[0]+(+y||0),p[1]+(+z||0)];}return [t,+x,+y];});}
function bodyScene(id,animated,T){const b=bodies[id],{env,scale,poster,gear,dur}=b,{C,path,place,line,group,ellipse}=T;const frames=world(b),st=timesFor(T,frames,poster,animated);let scene=terrain(T,env,gear);
 if(gear.includes('holds')){let ah=[];for(const f of frames)for(const i of [4,6,8,10]){const p=point(f,i);if(!ah.some(v=>Math.hypot(v[0]-p[0],v[1]-p[1])<9))ah.push(p);}for(const [j,[x,y]] of ah.entries())scene+=place(x,y+2,path('M-7 2Q-7 -2 -2 -3L4 -3Q8 0 6 3Q1 6-7 2Z',C.green,1,j%3?'#adbaa6':'#c9907f'));}
 if(gear.includes('team')){
  for(let i=0;i<2;i++){const ff=frames.map(f=>{let p=f[0]/100,x=57+i*46+22*p+48*p*p,y=-4-i*6-p*7;return [f[0],...f.slice(1).map((c,j)=>c+(j%2?y:x))];});scene+=figure(T,ff,scale,animated,dur,poster,{kit:i===0?C.green:C.ink});}
 }
 if(gear.includes('receiver'))scene+=group(figure(T,world({action:[[5,'contact',349,218],[32,'stride2',360,217],[57,'contact2',374,217],[77,'stride',386,217],[91,'contact',396,217]],scale:.63}),.63,animated,dur,poster,{kit:C.green}),'','opacity=".76"');
 if(gear.includes('poles'))for(const w of [8,10])scene+=pen(T,st,animated,dur,f=>{const k=point(f,w);return `M${T.fmt(k)}L${T.fmt([k[0]-34,232])}`;},'none',C.ink,2);
 if(gear.includes('rope')){const rf=T.close(frames),v=rf.map(f=>{let [l,r]=[point(f,10),point(f,8)];const delta=-Math.cos((f[0]-3)/46*Math.PI*2)*158;return `M${T.fmt(l)}C${T.fmt([l[0]-64,l[1]+delta])} ${T.fmt([r[0]+64,r[1]+delta])} ${T.fmt(r)}`;});let use=animated?0:rf.reduce((q,r,i)=>Math.abs(r[0]-poster)<Math.abs(rf[q][0]-poster)?i:q,0);scene+=`<path d="${v[use]}" stroke="${C.red}" fill="none" stroke-width="2.7">${animated?T.animate('d',v,T.keyTimes(rf),dur):''}</path>`;}
 const facing=b.action.some(a=>a[1].endsWith('-left'))?b.action.map(([t,n])=>[t,n.endsWith('-left')?-1:1]):null;const opts={facing,skates:gear.includes('skate'),helmet:gear.includes('skate'),gloves:gear.includes('gloves'),pack:gear.includes('pack'),water:gear.includes('swim'),back:gear.includes(' back'),belt:gear.includes('belt')};
 scene+=figure(T,frames,scale,animated,dur,poster,opts);
 if(gear.includes('map'))scene+=pen(T,st,animated,dur,f=>{const a=point(f,8),d=point(f,10);return `M${T.fmt([d[0]-2,d[1]-3])}l8-13 17 3-7 15Z`;},'#d6caa9',C.ink,1.1);
 if(b.dot.length){const bf=ballFrames(T,frames,b.dot);scene=terrain(T,env,gear)+path('M'+bf.map(f=>T.fmt(f.slice(1))).join('L'),C.redLight,1.45,'none','stroke-dasharray="3 6" opacity=".6"')+scene.slice(terrain(T,env,gear).length)+T.moving(T.ball(1.36,animated,1.6),bf,animated,dur,poster);}
 if(env==='water'||env==='deep'){const y=env==='deep'?137:151;scene+=path(`M33 ${y+25}q17 3 37 0m35 5q12 3 23 0m190 0q17 4 32 0m31 -5q18 3 39 0`,'#88a8a4',1.55);}
 return scene;
}
foot('elastico',56,'5 182 182 0 241 166 2 250 133|30 181 179 -2 244 156 24 262 131|47 182 179 1 268 153 40 285 127|58 185 179 -4 279 150 -24 269 125|75 181 176 -26 258 147 -53 230 111|89 171 164 -43 223 148 -60 172 86','cone');delete feet['sole-v-turn'];
pose('skate','side',{0:[8,-96],1:[4,-76],2:[-2,-49],3:[13,-27],4:[10,-3],5:[-22,-31],6:[-42,-14],7:[17,-66],8:[29,-69],9:[-16,-59],10:[-23,-49]});flipLimbs('skate2','skate');
gait('inline-skate-glide','park',2,['skate','side-narrow','skate2','side-narrow'],[[103,232],[210,230],[320,228]],3.6,'skate',1.43);delete bodies['walk-jog-return'];
const bikeNames=['cycle','cycling-cadence','cycling-climb','cycle-braking-zone','cycle-corner-line','cycle-slalom','cycle-stand-climb'];
const rowNames=['rowing-erg','row-boat-flatwater'];
function knee(hip,ankle,first,second){const dx=ankle[0]-hip[0],dy=ankle[1]-hip[1],dd=Math.hypot(dx,dy)||1,along=Math.max(0,Math.min(dd,(first*first-second*second+dd*dd)/(2*dd))),height=Math.sqrt(Math.max(0,first*first-along*along));return [hip[0]+along*dx/dd+height*dy/dd,hip[1]+along*dy/dd-height*dx/dd];}
function wheel(T,x,y,r,live,dur,braking=false){const {C,line,circle,group}=T;let spokes='';for(let i=0;i<8;i++){const a=Math.PI*i/8,dx=Math.cos(a)*(r-3),dy=Math.sin(a)*(r-3);spokes+=line(-dx,-dy,dx,dy,'#97a89d',.85);}return T.place(x,y,circle(0,0,r,C.paper,C.ink,3)+circle(0,0,r-4,'none','#aebbb0',1)+group((live?(braking?`<animateTransform attributeName="transform" type="rotate" values="0;220;325;360;360" keyTimes="0;.34;.58;.8;1" dur="${dur}s" repeatCount="indefinite"/>`:`<animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="${dur}s" repeatCount="indefinite"/>`):'')+spokes)+circle(0,0,2.7,C.green));}
function cycleSide(id,animated,T){const {C,group,path,line,place,circle,ellipse}=T;const hill=id.includes('climb'),stand=id.includes('stand'),brake=id.includes('braking'),cad=id.includes('cadence');const dur=brake?4.4:cad?1.35:stand?2.1:2.85;
 let output=terrain(T,hill?'ridge':'park',brake?'markers':'');if(brake)output+=path('M280 235l16-17m15 17 16-17m15 17 16-17',C.redLight,2);
 let frameArt=wheel(T,-56,0,30,animated,brake?dur:dur*.65,brake)+wheel(T,59,0,30,animated,brake?dur:dur*.65,brake)+path('M-56 0L-24 -46L4 -2L-56 0M-24 -46L35 -42L4 -2M35 -42L59 0M27 -56L36 -36M-30 -60L-23 -42',C.ink,4.3)+path('M-38 -59h17M27 -57l13 -3 7 5',C.ink,3.7)+circle(4,-2,7,C.paper,C.ink,1.7);
 let frames=[], pedals=[];const s=1.18;for(let i=0;i<=12;i++){
  const t=i/12,ang=(brake?Math.min(t*1.7,1):t)*Math.PI*2,x=4+13*Math.cos(ang),y=-2+13*Math.sin(ang),x2=8-x,y2=-4-y;
  const bob=stand?3.4*Math.sin(ang):.9*Math.sin(ang);const hip=stand?[-19,-76+bob]:[-29,-59+bob],sh=stand?[16,-88+bob]:[13,-83+bob],head=[sh[0]+8,sh[1]-14],ne=[x-5,y-2],fa=[x2-5,y2-2];
  const pts=[head,sh,hip,knee(hip,ne,stand?39:34,37),ne,knee(hip,fa,stand?39:34,37),fa,[24,-65],[42,-56],[17,-62],[38,-55]];frames.push([Math.round(t*1000)/10,...pts.flat()]);pedals.push([Math.round(t*1000)/10,x,y,x2,y2]);}
 const st=timesFor(T,pedals,24,animated);frameArt+=pen(T,st,animated,dur,f=>`M${T.fmt(f.slice(1,3))}L${T.fmt(f.slice(3,5))}`,'none',C.ink,2.8);
 frameArt+=figure(T,frames,1.06,animated,dur,24,{helmet:true});const rotation=hill?-9:0,origin=brake?[[0,131,194],[34,215,194],[58,259,194],[80,274,194],[100,274,194]]:[[0,221,188]];
 output+=T.moving(group(frameArt,`rotate(${rotation}) scale(${s})`),origin,animated,dur,33);
 if(cad){const pc=[[0,346,109],[100,346,109]];output+=circle(346,109,27,'none',C.line,1.2)+place(346,109,group((animated?'<animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="1.35s" repeatCount="indefinite"/>':'')+path('M-15 11L15 -11M-21 11h10m21-22h10',C.red,2.1)));}
 return output;
}
function cycleTop(id,animated,T){const {C,path,line,place,cone,group,ellipse,circle}=T;const slalom=id==='cycle-slalom';const coords=slalom?[[5,80,198,51],[20,139,135,63],[36,190,164,98],[51,239,98,59],[65,293,130,94],[79,344,70,61],[92,390,83,80]]:[[5,89,205,75],[21,156,183,66],[39,224,150,47],[57,261,99,38],[74,296,69,70],[92,390,58,85]];
 let out=slalom?path('M57 219L417 51',C.faint,1.4):path('M45 235Q206 229 258 139T437 92M46 172Q155 167 204 87T436 38',C.line,1.7);
 if(slalom){for(const [x,y] of [[150,160],[221,132],[289,108],[345,88]])out+=cone(x,y,.96);}else out+=cone(170,197,.85)+cone(242,126,.85)+cone(329,85,.85);
 out+=path('M'+coords.map(f=>T.fmt(f.slice(1,3))).join('L'),C.redLight,2,'none','stroke-dasharray="6 5"');
 let rider=path('M0 -39V-20M0 16v26',C.ink,4.7)+path('M0 -24L4 -7L0 15L-3 7M-14 -18Q0 -22 15 -17',C.ink,1.9)+path('M-9 0L-13 -10L-12 -16M9 0L14 -11L12 -16',C.ink,4.4)+path('M-9 0L-13 -10L-12 -16M9 0L14 -11L12 -16',C.warm,2.9)+path('M-8 5Q-8 -8 0 -12Q10 -9 9 3L5 12H-5Z',C.ink,1.3,C.red)+path('M-6 10L-8 20L-6 22M5 9L8 12L7 18',C.ink,4)+circle(0,-10,6.1,C.warm,C.ink,1)+path('M-5 -10Q-6 -16 0 -17Q6 -16 5 -10L0 -8Z',C.ink,1,C.green);
 out+=T.moving(group(rider,'scale(1.19)'),coords,animated,4.4,37);return out;
}
function rowing(id,animated,T){const boat=id==='row-boat-flatwater',dur=boat?3.9:3.25;const {C,path,line,ellipse,rect,circle,place,group}=T;
 let out=boat?terrain(T,'water',''):terrain(T,'plain','');const raw=[
 [4,[316,197],[321,150],[335,125],[346,190],[351,217],[344,187],[348,217],[343,155],[364,164],[338,155],[359,164]],
 [26,[280,197],[281,145],[289,120],[321,187],[351,217],[316,186],[348,217],[308,152],[338,163],[306,156],[335,165]],
 [49,[246,197],[232,147],[230,120],[302,204],[351,217],[296,203],[348,217],[248,174],[272,162],[242,171],[266,161]],
 [67,[248,197],[246,146],[250,120],[304,205],[351,217],[298,204],[348,217],[272,151],[304,160],[270,154],[301,162]],
 [88,[307,197],[317,149],[331,124],[343,190],[351,217],[339,188],[348,217],[340,155],[361,164],[337,156],[358,165]],
 [96,[316,197],[321,150],[335,125],[346,190],[351,217],[344,187],[348,217],[343,155],[364,164],[338,155],[359,164]]];
 // Bring the body toward the middle of the plate while preserving the fixed foot stretcher.
 let frames=raw.map(([t,hip,sh,head,k,a,k2,a2,e,w,e2,w2])=>[t,...[head,sh,hip,k,a,k2,a2,e,w,e2,w2].flatMap(p=>[p[0]-59,p[1]-3])]);const st=timesFor(T,frames,49,animated);
 if(boat){out+=path('M49 207Q89 235 223 238Q342 239 429 206Q362 218 245 217Q148 218 49 207Z',C.ink,1.8,'#b4a78b')+path('M84 217Q239 250 395 217',C.green,1.4);}
 else{out+=line(99,204,293,204,C.ink,4.8)+path('M119 205l-8 21m155-22 8 22M102 227h22m140 0h20',C.ink,3.1)+circle(349,177,31,C.paper,C.ink,3)+circle(349,177,24,'#dfe4da',C.line,2)+path('M251 204l63-38 25 12',C.ink,4.4)+path('M279 220l20-35',C.ink,5.2);}
 out+=pen(T,st,animated,dur,f=>{const h=point(f,2);return `M${T.fmt([h[0]-11,h[1]+4])}h23`;},'none',C.ink,5);
 if(!boat)out+=pen(T,st,animated,dur,f=>`M${T.fmt(point(f,8))}L318 169`,'none',C.green,2);
 out+=figure(T,frames,1.39,animated,dur,49,{});
 if(boat){for(const [i,sign] of [[8,1],[10,-1]]){const blade=f=>{const [x,y]=point(f,i);return [T.round(231+(231-x)*.80),T.round(sign===1?222+(290-x)*.23:125-(290-x)*.23)];};out+=pen(T,st,animated,dur,f=>`M${T.fmt(point(f,i))}L${T.fmt(blade(f))}`,'none',C.ink,2.5);out+=pen(T,st,animated,dur,f=>{const [x,y]=blade(f);return `M${x} ${y}l${sign*-5} ${sign*10}l7 3 5-9Z`;},'#a98164',C.ink,1.05);}}
 return out;
}
export const specialIds=Object.freeze([...Object.keys(feet),...Object.keys(bodies),...bikeNames,...rowNames]);
export function drawSpecial(id,animated,T){if(feet[id])return footScene(id,animated,T);if(bodies[id])return bodyScene(id,animated,T);if(bikeNames.includes(id))return ['cycle-slalom','cycle-corner-line'].includes(id)?cycleTop(id,animated,T):cycleSide(id,animated,T);if(rowNames.includes(id))return rowing(id,animated,T);return '';}
