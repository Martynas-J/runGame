import { expect, test } from '@playwright/test';

const errorsByPage = new WeakMap();
const evaluateGame = (page, source) => page.evaluate(code => eval(code), source);

test.beforeEach(async ({ page }) => {
  const errors = [];
  errorsByPage.set(page, errors);
  page.on('pageerror', error => errors.push(error.stack || error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Žaisti' }).click();
});

test.afterEach(async ({ page }) => {
  expect(errorsByPage.get(page)).toEqual([]);
});

test('all combat panels render and preserve the inventory grid', async ({ page }) => {
  await page.locator('#t5').click();
  await expect(page.locator('#spell-list [data-spell]')).toHaveCount(13);
  await page.locator('[data-spell="wind_strike"]').click();
  await expect(page.locator('[data-spell="wind_strike"]')).toHaveClass(/selected/);
  await page.locator('#t6').click();
  await expect(page.locator('#prayer-list [data-prayer]')).toHaveCount(10);
  await page.locator('[data-prayer="thick_skin"]').click();
  await expect(page.locator('[data-prayer="thick_skin"]')).toHaveClass(/active/);
  await page.locator('#t3').click();
  await expect(page.locator('#combat-style option')).toHaveCount(4);
  await page.locator('#t1').click();
  await expect(page.locator('#inv')).toHaveCSS('display', 'grid');
  await expect(page.locator('#inv .sl')).toHaveCount(28);
});

test('skill cards show progress and XP remaining to the next level', async ({ page }) => {
  await page.locator('#t2').click();
  const result = await evaluateGame(page, `(()=>{
    const read=()=>{
      rSk();const card=document.querySelector('[data-skill="mg"]'),bar=card.querySelector('[role="progressbar"]');
      return{
        level:card.querySelector('.skc-head b').textContent,
        now:Number(bar.getAttribute('aria-valuenow')),
        max:Number(bar.getAttribute('aria-valuemax')),
        width:parseFloat(bar.firstElementChild.style.width),
        remaining:card.querySelector('.sk-remaining').textContent
      };
    };
    XP.mg=41;const first=read();
    XP.mg=XT[2]+(XT[3]-XT[2])/2;const second=read();
    XP.mg=XT[99];const capped=read();
    return{first,second,capped,thresholds:[XT[2],XT[3]]};
  })()`);
  expect(result.first.level).toBe('1');
  expect(result.first.now).toBe(41);
  expect(result.first.max).toBe(result.thresholds[0]);
  expect(result.first.width).toBeCloseTo(41 / result.thresholds[0] * 100, 4);
  expect(result.first.remaining).toBe(`Liko ${Math.ceil(result.thresholds[0] - 41)} XP`);
  expect(result.second.level).toBe('2');
  expect(result.second.width).toBeCloseTo(50, 4);
  expect(result.second.remaining).toBe(`Liko ${Math.ceil(result.thresholds[1] - (result.thresholds[0] + result.thresholds[1]) / 2)} XP`);
  expect(result.capped).toMatchObject({level:'99',remaining:'Maks. lygis',width:100});
  expect(result.capped.now).toBe(result.capped.max);
});

test('inventory panel can be minimized and restored without changing the open tab', async ({ page }) => {
  await page.locator('#t2').click();
  await page.locator('#side-toggle').click();
  await expect(page.locator('#side')).toHaveClass(/minimized/);
  await expect(page.locator('#side-toggle')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#tabs')).toBeHidden();
  await page.locator('#side-toggle').click();
  await expect(page.locator('#side')).not.toHaveClass(/minimized/);
  await expect(page.locator('#side-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#sk')).toHaveCSS('display', 'grid');
});

test('map work actions animate and smelting uses an action cooldown', async ({ page }) => {
  const result = await evaluateGame(page, `(()=>{
    const targets=['tree','cu','f1','range','furnace','npc'].map(type=>[...OBJ.values()].find(o=>o.t===type));
    const animated=[];
    for(let i=0;i<targets.length;i++){
      const o=targets[i];if(!o)continue;
      P.act={t:'o',o};P.cd=1;draw(performance.now()+i*80);animated.push(o.t);
    }
    const furnace=targets.find(o=>o?.t==='furnace');
    INV.fill(null);for(const id of Object.keys(STACKS))delete STACKS[id];
    P.x=furnace.x-1;P.y=furnace.y;P.px=P.x;P.py=P.y;give('cu');give('tin');
    P.act={t:'o',o:furnace};P.cd=0;doAct();
    return{animated,cooldown:P.cd,bar:INV.includes('bronze_bar')};
  })()`);
  expect(result.animated).toEqual(['tree','cu','f1','range','furnace','npc']);
  expect(result).toMatchObject({cooldown:3,bar:true});
});

test('player visibly changes body pose while chopping', async ({ page }) => {
  const result = await evaluateGame(page, `(()=>{
    const target={t:'tree',x:P.x+1,y:P.y,dep:0},original=Math.random;
    Math.random=()=>.99;
    try{useObj(target);tick()}finally{Math.random=original}
    const actionStarted=P.act?.o===target&&P.cd>0&&!P.path.length;
    const scale=cv.width/W,x=Math.round((cam.x+(P.x+.5)*TS)*scale),y=Math.round((cam.y+(P.y+1)*TS-18)*scale);
    const capture=()=>g.getImageData(Math.max(0,x-45),Math.max(0,y-48),90,90).data;
    const now=performance.now()+100;draw(now);const before=capture();
    tk++;draw(now+450);const after=capture();
    let changed=0;for(let i=0;i<before.length;i+=4)if(Math.abs(before[i]-after[i])+Math.abs(before[i+1]-after[i+1])+Math.abs(before[i+2]-after[i+2])>30)changed++;
    return{actionStarted,changed};
  })()`);
  expect(result.actionStarted).toBe(true);
  expect(result.changed).toBeGreaterThan(20);
});

test('mobile tap coordinates match the visible tile and center the player in the map area', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.reload();
  await page.getByRole('button', { name: 'Žaisti' }).click();
  const result = await evaluateGame(page, `(()=>{
    const target=[[P.x+1,P.y],[P.x-1,P.y],[P.x,P.y+1],[P.x,P.y-1]]
      .find(([x,y])=>walk(x,y)&&!mobs.some(m=>m.hp>0&&m.x===x&&m.y===y));
    const rect=cv.getBoundingClientRect(),event={
      clientX:rect.left+((target[0]+.5)*TS+cam.x)*rect.width/W,
      clientY:rect.top+((target[1]+.5)*TS+cam.y)*rect.height/H
    };
    const mapped=tpos(event);
    click(event,false);
    return{
      target,mapped,pathEnd:P.path.at(-1),
      playerX:cam.x+(P.x+.5)*TS,availableMapCenter:$('side').getBoundingClientRect().left/2
    };
  })()`);
  expect(result.mapped).toEqual(result.target);
  expect(result.pathEnd).toEqual(result.target);
  expect(result.playerX).toBeCloseTo(result.availableMapCenter, 0);
});

test('shop menu sells selected goods and lists food and weapons', async ({ page }) => {
  const result = await evaluateGame(page, `(()=>{
    INV.fill(null);for(const id of Object.keys(STACKS))delete STACKS[id];
    GP=0;give('air_rune',10);give('log');give('cs');give('bronze_sword');
    const shop=[...OBJ.values()].find(o=>o.t==='shop');
    click({clientX:(shop.x+.5)*TS+cam.x,clientY:(shop.y+.5)*TS+cam.y},false);
    const menuLabels=[...$('cm').children].map(option=>option.textContent);
    const menuOpened=$('cm').style.display==='block';
    const saleOptions=menuLabels.filter(option=>option.startsWith('Parduoti'));
    const unchangedBeforeSale=GP===0&&INV.includes('air_rune')&&INV.includes('log');
    [...$('cm').children].find(option=>option.textContent.startsWith('Parduoti '+IT.log.n.toLowerCase()))?.click();
    return{
      saleOptions,runeOption:saleOptions.some(option=>option==='Parduoti '+IT.air_rune.n.toLowerCase()+' ×10 ('+(IT.air_rune.v*10)+' gp)'),
      foodOption:saleOptions.some(option=>option.startsWith('Parduoti '+IT.cs.n.toLowerCase())),
      weaponOption:saleOptions.some(option=>option.startsWith('Parduoti '+IT.bronze_sword.n.toLowerCase())),
      menuOpened,unchangedBeforeSale,
      gold:GP,expectedGold:IT.log.v,totalValue:IT.air_rune.v*10+IT.log.v+IT.cs.v+IT.bronze_sword.v,
      runes:INV.includes('air_rune'),logs:INV.includes('log'),runeCount:stackCount('air_rune'),
      food:INV.includes('cs'),equipment:INV.includes('bronze_sword')
    };
  })()`);
  expect(result.menuOpened).toBe(true);
  expect(result.unchangedBeforeSale).toBe(true);
  expect(result.saleOptions).toContain('Parduoti viską (' + result.totalValue + ' gp)');
  expect(result.runeOption).toBe(true);
  expect(result.foodOption).toBe(true);
  expect(result.weaponOption).toBe(true);
  expect(result).toMatchObject({
    gold:result.expectedGold,runes:true,logs:false,runeCount:10,food:true,equipment:true
  });
});

test('sell everything removes all inventory items including food and weapons', async ({ page }) => {
  const result = await evaluateGame(page, `(()=>{
    INV.fill(null);for(const id of Object.keys(STACKS))delete STACKS[id];
    GP=0;give('air_rune',10);give('cs');give('bronze_sword');
    const value=shopSaleValue(),shop=[...OBJ.values()].find(o=>o.t==='shop');
    click({clientX:(shop.x+.5)*TS+cam.x,clientY:(shop.y+.5)*TS+cam.y},false);
    [...$('cm').children].find(option=>option.textContent.startsWith('Parduoti viską'))?.click();
    return{gold:GP,value,remaining:INV.filter(Boolean),stacks:Object.keys(STACKS)};
  })()`);
  expect(result).toEqual({gold:result.value,value:result.value,remaining:[],stacks:[]});
});

test('long shop menu scrolls and remains within a small screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 480 });
  const result = await evaluateGame(page, `(()=>{
    INV.fill('log');
    const shop=[...OBJ.values()].find(o=>o.t==='shop');
    menu(350,450,eOpts({o:shop}),OT.shop.n);
    const panel=$('cm'),bounds=panel.getBoundingClientRect();
    const scrollable=panel.scrollHeight>panel.clientHeight;
    panel.scrollTop=panel.scrollHeight;
    const last=panel.lastElementChild.getBoundingClientRect();
    return{
      bounds:{left:bounds.left,right:bounds.right,top:bounds.top,bottom:bounds.bottom},
      viewport:{width:innerWidth,height:innerHeight},
      scrollable,scrolled:panel.scrollTop>0,
      lastActionVisible:last.top>=bounds.top&&last.bottom<=bounds.bottom
    };
  })()`);
  expect(result.bounds.left).toBeGreaterThanOrEqual(0);
  expect(result.bounds.right).toBeLessThanOrEqual(result.viewport.width);
  expect(result.bounds.top).toBeGreaterThanOrEqual(0);
  expect(result.bounds.bottom).toBeLessThanOrEqual(result.viewport.height);
  expect(result.scrollable).toBe(true);
  expect(result.scrolled).toBe(true);
  expect(result.lastActionVisible).toBe(true);
});

test('ore inventory icons are angular mineral chunks instead of circles', async ({ page }) => {
  const icons = await evaluateGame(page, `(()=>{
    INV.splice(0,4,'cu','tin','fe','ag');rInv();
    return [...document.querySelectorAll('#inv .ore-icon')].map(icon=>({
      className:icon.className,
      shape:getComputedStyle(icon).clipPath,
      borderRadius:getComputedStyle(icon).borderRadius
    }));
  })()`);
  expect(icons.map(icon=>icon.className)).toEqual([
    'ore-icon ore-cu','ore-icon ore-tin','ore-icon ore-fe','ore-icon ore-ag'
  ]);
  expect(icons.every(icon=>icon.shape.includes('polygon')&&icon.borderRadius==='0px')).toBe(true);
});

test('map monsters use reticles and resources use matching hover icons', async ({ page }) => {
  const targets = await evaluateGame(page, `(()=>{
    const find=(kind,items)=>{
      for(const item of items){
        const x=(item.x+.5)*TS+cam.x;
        const base=(item.y+1)*TS-4+cam.y;
        const y=kind==='mob'?base-25:kind==='tree'?base-90:base-20;
        if(x<0||x>=W||y<0||y>=H)continue;
        if(document.elementFromPoint(x,y)!==cv)continue;
        const hit=entityAtPointer({clientX:x,clientY:y});
        if((kind==='mob'?hit?.m:hit?.o)===item)return{x,y};
      }
      return null;
    };
    const tree={x:27,y:31,t:'tree',dep:0};OBJ.set(key(tree.x,tree.y),tree);
    return{
      mob:find('mob',mobs.filter(m=>m.hp>0)),
      tree:find('tree',[tree]),
      object:find('object',[...OBJ.values()].filter(o=>['altar','furnace','range','npc','shop'].includes(o.t)))
    };
  })()`);
  expect(targets.mob).not.toBeNull();
  await page.mouse.move(targets.mob.x, targets.mob.y);
  expect(await evaluateGame(page, 'cv.style.cursor')).toBe('none');
  expect(await evaluateGame(page, 'Boolean(hoveredEntity?.m)')).toBe(true);
  await expect(page.locator('#map-cursor')).toHaveClass(/reticle/);
  await expect(page.locator('#map-cursor-icon')).toBeEmpty();
  expect(await page.locator('#hv').innerText()).not.toBe('Eiti čia');
  expect(targets.tree).not.toBeNull();
  await page.mouse.move(targets.tree.x, targets.tree.y);
  expect(await evaluateGame(page, 'cv.style.cursor')).toBe('none');
  expect(await evaluateGame(page, 'hoveredEntity?.o?.t')).toBe('tree');
  await expect(page.locator('#map-cursor')).toHaveClass(/resource/);
  await expect(page.locator('#map-cursor-icon')).toHaveText('🪓');
  expect(targets.object).not.toBeNull();
  await page.mouse.move(targets.object.x, targets.object.y);
  expect(await evaluateGame(page, 'cv.style.cursor')).toBe('none');
  expect(await evaluateGame(page, 'Boolean(hoveredEntity?.o)')).toBe(true);
  await expect(page.locator('#map-cursor')).toHaveClass(/object/);
  expect(await page.locator('#hv').innerText()).not.toBe('Eiti čia');
});

test('a legacy save loads and upgrades without losing inventory or gold', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rz1', JSON.stringify({
    xp: { att: 12, str: 0, def: 0, hp: 1154, wc: 0, mn: 0, fs: 0, ck: 0, sm: 0 },
    inv: ['log'],
    gp: 23
  })));
  await page.reload();
  await page.getByRole('button', { name: 'Žaisti' }).click();
  const migrated = await evaluateGame(page, 'save(); JSON.parse(localStorage.getItem("rz1"))');
  expect(migrated.version).toBe(3);
  expect(migrated.inv[0]).toBe('log');
  expect(migrated.gp).toBe(23);
  expect(migrated.xp.att).toBe(12);
});

test('a version 2 world migrates and gains bosses and an altar', async ({ page }) => {
  const legacy = await evaluateGame(page, `(()=>{
    const s=currentSave();s.version=2;
    delete s.stacks;delete s.prayer;delete s.combatStyle;delete s.ammo;
    delete s.equip.ammo;delete s.player.boosts;delete s.player.burn;delete s.player.rooted;
    s.world.mobs=s.world.mobs.filter(m=>!MB[m.t].boss);
    s.world.objects=s.world.objects.filter(o=>o.t!=='altar');
    s.world.mobs.forEach(m=>delete m.specialCd);
    localStorage.setItem('rz1',JSON.stringify(s));return true;
  })()`);
  expect(legacy).toBe(true);
  await page.reload();
  const upgraded = await evaluateGame(page, `({
    locked:saveLocked,version:JSON.parse(localStorage.getItem('rz1')).version,
    bosses:mobs.filter(m=>MB[m.t].boss).length,altar:[...OBJ.values()].some(o=>o.t==='altar')
  })`);
  expect(upgraded).toEqual({ locked: false, version: 2, bosses: 2, altar: true });
});

test('ranged combat consumes one equipped arrow and grants ranged XP', async ({ page }) => {
  const result = await evaluateGame(page, `(()=>{
    give('shortbow'); equipItem(INV.indexOf('shortbow'));
    give('bronze_arrow',5); equipItem(INV.indexOf('bronze_arrow'));
    const m=mobs.find(m=>m.t==='c');m.x=P.x+1;m.y=P.y;m.hx=m.x;m.hy=m.y;m.hp=m.max=MB.c.hp;
    COMBAT_STYLE='ranged_accurate';
    const original=Math.random,rolls=[.1,.5];Math.random=()=>rolls.shift()??.5;
    shoot(m);P.cd=0;doAct();Math.random=original;
    return{ammo:AMMO,xp:XP.rng,hp:m.hp};
  })()`);
  expect(result.ammo).toBe(4);
  expect(result.xp).toBeGreaterThan(0);
  expect(result.hp).toBeLessThan(3);
});

test('magic spells spend runes, grant XP, and teleport', async ({ page }) => {
  const result = await evaluateGame(page, `(()=>{
    XP.mg=50000;give('air_rune',5);give('mind_rune',2);
    const m=mobs.find(m=>m.t==='c');m.x=P.x+1;m.y=P.y;m.hx=m.x;m.hy=m.y;m.hp=m.max=MB.c.hp;
    const original=Math.random,rolls=[.1,.5];Math.random=()=>rolls.shift()??.5;
    castSpell(SPELLS[0],m);P.cd=0;doAct();Math.random=original;
    const hp=m.hp,air=stackCount('air_rune'),xp=XP.mg;
    give('law_rune',1);castSpell(SPELLS.find(s=>s.id==='home_teleport'));
    return{hp,air,airAfter:stackCount('air_rune'),law:stackCount('law_rune'),xp,x:P.x,y:P.y,spells:SPELLS.length};
  })()`);
  expect(result.spells).toBeGreaterThanOrEqual(12);
  expect(result.hp).toBeLessThan(3);
  expect(result.air).toBe(4);
  expect(result.airAfter).toBe(1);
  expect(result.law).toBe(1);
  expect(result.xp).toBeGreaterThan(50000);
  expect([result.x, result.y]).toEqual([29, 33]);
});

test('starter monsters drop the two runes needed for the first spell', async ({ page }) => {
  const result = await evaluateGame(page, `(()=>{
    INV.fill(null);for(const id of Object.keys(STACKS))delete STACKS[id];
    const original=Math.random;Math.random=()=>0;
    try{kill({t:'c'});kill({t:'r'})}finally{Math.random=original}
    const shop=[...OBJ.values()].find(o=>o.t==='shop');
    const options=eOpts({o:shop}),labels=options.map(option=>option.t);
    GP=40;options.find(option=>option.t==='Pirkti 10 proto runų (40 gp)').f();
    return{
      air:stackCount('air_rune'),mind:stackCount('mind_rune'),
      airPurchase:labels.includes('Pirkti 1 oro runą (2 gp)'),
      mindPurchase:labels.includes('Pirkti 1 proto runą (4 gp)'),
      mindBundle:labels.includes('Pirkti 10 proto runų (40 gp)'),gold:GP
    };
  })()`);
  expect(result).toEqual({air:1,mind:11,airPurchase:true,mindPurchase:true,mindBundle:true,gold:0});
});

test('food heals during combat and potions boost combat levels', async ({ page }) => {
  const result = await evaluateGame(page, `(()=>{
    give('cs');P.hp=1;P.cd=0;const m=mobs.find(m=>m.t==='c');P.act={t:'f',m};
    invUse(INV.indexOf('cs'));const hp=P.hp,continues=P.act.t==='f';
    give('strength_potion');invUse(INV.indexOf('strength_potion'));
    return{hp,continues,boost:P.boosts.str,effective:effectiveLevel('str'),remaining:INV.includes('strength_potion')};
  })()`);
  expect(result.hp).toBe(4);
  expect(result.continues).toBe(true);
  expect(result.boost).toBe(30);
  expect(result.effective).toBeGreaterThan(1);
  expect(result.remaining).toBe(false);
});

test('prayers drain energy, altars restore it, and bosses use unique abilities', async ({ page }) => {
  const result = await evaluateGame(page, `(()=>{
    XP.pr=5000;PRAYER.points=L('pr');rPrayer();
    PRAYER.active=['thick_skin'];PRAYER.drain=0;
    for(let i=0;i<10;i++)tick();
    const drained=PRAYER.points;
    PRAYER.points=0;P.x=27;P.y=29;P.cd=0;P.act={t:'o',o:OBJ.get(key(28,29))};doAct();
    const restored=PRAYER.points;
    P.hp=100;P.act=null;P.path=[];
    const forest=mobs.find(m=>m.t==='fg');forest.x=P.x+1;forest.y=P.y;forest.specialCd=1;
    tick();const rooted=P.rooted;
    const wyrm=mobs.find(m=>m.t==='cw');wyrm.x=P.x+2;wyrm.y=P.y;wyrm.specialCd=1;
    tick();const burned=P.burn;
    P.act=null;P.path=[];P.hp=1;P.burn=1;P.rooted=2;P.boosts.str=10;PRAYER.active=['thick_skin'];tk=2;tick();
    return{drained,restored,max:L('pr'),rooted,burn:burned,deathBurn:P.burn,deathRoot:P.rooted,boost:P.boosts.str,active:PRAYER.active.length,bosses:mobs.filter(m=>MB[m.t].boss).length};
  })()`);
  expect(result.drained).toBeLessThan(result.restored);
  expect(result.restored).toBe(result.max);
  expect(result.rooted).toBeGreaterThan(0);
  expect(result.burn).toBeGreaterThan(0);
  expect(result.bosses).toBe(2);
  expect(result.deathBurn).toBe(0);
  expect(result.deathRoot).toBe(0);
  expect(result.boost).toBe(0);
  expect(result.active).toBe(0);
});

test('new equipment, ammunition, prayer, and skill data survive reload', async ({ page }) => {
  await evaluateGame(page, `(()=>{
    give('shortbow');equipItem(INV.indexOf('shortbow'));
    give('iron_arrow',12);equipItem(INV.indexOf('iron_arrow'));
    give('air_rune',15);XP.mg=1200;XP.pr=1200;
    PRAYER.points=2;PRAYER.active=['thick_skin'];
    COMBAT_STYLE='ranged_rapid';save();
  })()`);
  await page.reload();
  const state = await evaluateGame(page, `({
    version:JSON.parse(localStorage.getItem('rz1')).version,
    weapon:EQUIP.weapon,ammo:EQUIP.ammo,ammoCount:AMMO,
    runes:stackCount('air_rune'),prayer:PRAYER.points,
    active:PRAYER.active,style:COMBAT_STYLE,mg:XP.mg
  })`);
  expect(state).toMatchObject({
    version: 3, weapon: 'shortbow', ammo: 'iron_arrow', ammoCount: 12,
    runes: 15, prayer: 2, active: ['thick_skin'], style: 'ranged_rapid', mg: 1200
  });
});

test('combat panels remain usable at a mobile viewport', async ({ page }) => {
  for (const width of [360, 375, 390, 412, 430]) {
    await page.setViewportSize({ width, height: 812 });
    await page.reload();
    await page.getByRole('button', { name: 'Žaisti' }).click();
    const layout = await evaluateGame(page, `({
      viewport:innerWidth,
      side:document.getElementById('side').getBoundingClientRect().toJSON(),
      tabs:[...document.querySelectorAll('#tabs button')].map(b=>b.getBoundingClientRect().toJSON())
    })`);
    expect(layout.side.left).toBeGreaterThanOrEqual(0);
    expect(layout.side.right).toBeLessThanOrEqual(layout.viewport);
    expect(layout.tabs.every(r=>r.left>=layout.side.left&&r.right<=layout.side.right)).toBe(true);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  const inventorySlot = await evaluateGame(page, `(()=>{
    give('log');
    const slot=document.querySelector('#inv .sl');
    const rect=slot.getBoundingClientRect(),style=getComputedStyle(slot);
    return{width:rect.width,height:rect.height,radius:parseFloat(style.borderTopLeftRadius),icon:slot.textContent};
  })()`);
  expect(inventorySlot.radius).toBeLessThanOrEqual(2);
  expect(inventorySlot.width).toBeGreaterThan(30);
  expect(inventorySlot.height).toBeGreaterThan(30);
  expect(inventorySlot.icon).toBe('🪵');
  const tabs = await page.locator('#tabs button').evaluateAll(buttons => buttons.map(button => ({
    label: button.getAttribute('aria-label'),
    width: button.getBoundingClientRect().width,
    height: button.getBoundingClientRect().height
  })));
  expect(tabs.map(tab => tab.label)).toEqual(expect.arrayContaining(['Magija', 'Maldos', 'Nustatymai']));
  expect(tabs.every(tab => tab.width >= 44 && tab.height >= 44)).toBe(true);
  await expect(page.locator('#settings-button')).toBeVisible();
  await page.locator('#settings-button').click();
  await expect(page.locator('#options')).toBeVisible();
  await page.locator('#options-close').click();
  const playerPosition = await evaluateGame(page, `({
    x:cam.x+(P.x+.5)*TS,y:cam.y+(P.y+.5)*TS,
    sideLeft:document.getElementById('side').getBoundingClientRect().left,
    sideTop:document.getElementById('side').getBoundingClientRect().top
  })`);
  expect(playerPosition.x).toBeLessThan(playerPosition.sideLeft);
  expect(playerPosition.y).toBeLessThan(playerPosition.sideTop);
  await page.locator('#t5').click();
  await expect(page.locator('#spell-list')).toBeVisible();
  await page.locator('#t6').click();
  await expect(page.locator('#prayer-list')).toBeVisible();
  const panel = await page.locator('#side').boundingBox();
  expect(panel.x + panel.width).toBeLessThanOrEqual(375);
  await page.locator('#t7').click();
  await expect(page.locator('#resolution-select')).toBeVisible();
  await page.locator('#resolution-select').selectOption('low');
  await expect.poll(() => evaluateGame(page, '({mode:RESOLUTION_MODE,width:cv.width,height:cv.height})')).toMatchObject({
    mode: 'low'
  });
  expect(await evaluateGame(page, 'cv.width')).toBeGreaterThanOrEqual(281);
  await expect(page.locator('#ui-scale-select')).toBeVisible();
  await page.locator('#ui-scale-select').selectOption('small');
  const compactPanel = await page.locator('#side').boundingBox();
  expect(compactPanel.width).toBeGreaterThanOrEqual(190);
  expect(compactPanel.width).toBeLessThanOrEqual(200);
  await page.locator('#options-close').click();
  await expect(page.locator('#inv')).toBeVisible();
});
