// Car driving on a hilly, winding road.
// The scene is drawn on a canvas each frame so the road can bend up and down,
// each wheel follows the road on its own, and the body rides on springy suspension.

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');
const speedLabel = document.getElementById('speed');

// ---------- images ----------
const images = {};
const files = { car: 'car.png', wheel: 'wheel.png', sky: 'sky.jpg' };

// ---------- sizes (design units; the whole scene is scaled to fit the window) ----------
const CAR_W = 480, CAR_H = 200.7;           // red modified off-road truck (car.png is 2200 x 920)
const WHEEL_R = 45.8;                       // off-road tyre radius
const BACK_WHEEL  = { x: -130.9, y: 52.4 }; // wheel centres relative to car centre
const FRONT_WHEEL = { x: 130.9,  y: 52.4 };
const ROAD_THICK = 170;                     // road band height
const LANE_LINE = 78;                       // dashed centre line, from road top edge
const CONTACT = 120;                        // where the tyres touch, from road top edge

let W, H, DPR, S, VW, VH;                   // window size, pixel ratio, scale, view size in design units

function resize() {
	DPR = Math.min(window.devicePixelRatio || 1, 2);
	W = window.innerWidth; H = window.innerHeight;
	canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
	S = Math.max(0.5, Math.min(H / 720, W / 1100));
	VW = W / S; VH = H / S;
}
window.addEventListener('resize', resize);

// ---------- the road: smooth hills made from a few sine waves ----------
function hill(x) {
	return 80 * Math.sin(x * 0.0019)
	     + 38 * Math.sin(x * 0.0043 + 1.3)
	     + 10 * Math.sin(x * 0.0105 + 0.7)
	     + 1.2 * Math.sin(x * 0.06);          // tiny bumps in the asphalt
}
const roadTop = x => -hill(x);             // y of the road's far edge (y grows downward)
const contactY = x => roadTop(x) + CONTACT;

// y of a wheel centre resting on the road (checks several points so it never sinks into a crest)
function wheelCenterY(x) {
	let best = Infinity;
	for (let i = -4; i <= 4; i++) {
		const dx = (i / 4) * WHEEL_R * 0.8;
		const y = contactY(x + dx) - Math.sqrt(WHEEL_R * WHEEL_R - dx * dx);
		if (y < best) best = y;
	}
	return best;
}

// small repeatable random numbers for placing trees and bushes
function rand(i) {
	const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
	return s - Math.floor(s);
}

// ---------- state ----------
const car = {
	x: 0, v: 560, acc: 0,
	body: { y: 0, vy: 0, a: 0, va: 0 },
	wheelRot: 0,
};
let camX = 0, camY = 0, camY0 = 0, t = 0;
const smoke = [];
let smokeTimer = 0;
let asphalt;

function makeAsphalt() {
	const c = document.createElement('canvas');
	c.width = c.height = 256;
	const g = c.getContext('2d');
	g.fillStyle = '#3c3e43'; g.fillRect(0, 0, 256, 256);
	for (let i = 0; i < 2600; i++) {
		const v = 40 + Math.random() * 70 | 0;
		g.fillStyle = `rgba(${v},${v},${v + 4},${0.25 + Math.random() * 0.5})`;
		g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 1.6, 1 + Math.random() * 1.6);
	}
	asphalt = ctx.createPattern(c, 'repeat');
}

// ---------- physics ----------
function bodyTarget() {
	const xb = car.x + BACK_WHEEL.x, xf = car.x + FRONT_WHEEL.x;
	const yb = wheelCenterY(xb), yf = wheelCenterY(xf);
	const a = Math.atan2(yf - yb, xf - xb);
	// place the body so its wheel arches sit over the two wheels
	const mx = (xb + xf) / 2, my = (yb + yf) / 2;
	const ox = (BACK_WHEEL.x + FRONT_WHEEL.x) / 2, oy = BACK_WHEEL.y;
	const cos = Math.cos(a), sin = Math.sin(a);
	return { x: mx - (ox * cos - oy * sin), y: my - (ox * sin + oy * cos), a, yb, yf };
}

function update(dt) {
	t += dt;

	// speed: the driver aims for a cruising speed that slowly changes;
	// climbing a hill slows the car, going downhill speeds it up
	const slope = (roadTop(car.x + 6) - roadTop(car.x - 6)) / 12;      // + means downhill
	const target = 600 + 140 * Math.sin(t * 0.11) + 60 * Math.sin(t * 0.37 + 1);
	const throttle = (target - car.v) * 0.9;
	const gravity = 520 * slope / Math.sqrt(1 + slope * slope);
	const acc = throttle + gravity;
	car.v = Math.max(260, Math.min(980, car.v + acc * dt));
	car.acc += (acc - car.acc) * Math.min(1, dt * 3);
	car.x += car.v * dt;
	car.wheelRot += (car.v * dt) / WHEEL_R;

	// suspension: the body is pulled toward where the wheels say it should be, with a little bounce
	const tg = bodyTarget();
	const b = car.body;
	b.vy += ((tg.y - b.y) * 170 - b.vy * 10) * dt;
	b.y += b.vy * dt;
	b.y = Math.max(tg.y - 7, Math.min(tg.y + 7, b.y));
	// nose lifts a little when speeding up and dips when slowing down
	const pitch = Math.max(-0.035, Math.min(0.035, -car.acc * 0.00011));
	b.va += ((tg.a + pitch - b.a) * 190 - b.va * 13) * dt;
	b.a += b.va * dt;

	// camera follows the car, lagging behind vertically so you feel the hills
	camX = car.x - VW * 0.40;
	const camTarget = contactY(car.x) - VH * 0.76;
	camY += (camTarget - camY) * (1 - Math.exp(-dt * 2.2));

	// exhaust puffs
	smokeTimer -= dt;
	if (smokeTimer <= 0) {
		smokeTimer = 0.06;
		const cos = Math.cos(b.a), sin = Math.sin(b.a);
		const ex = -214, ey = 48;            // exhaust tip
		smoke.push({ x: car.x + ex * cos - ey * sin, y: b.y + ex * sin + ey * cos,
			vx: car.v * 0.9 - 40, vy: -10 - Math.random() * 8, life: 0, max: 0.45 + Math.random() * 0.25 });
	}
	for (let i = smoke.length - 1; i >= 0; i--) {
		const p = smoke[i];
		p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97;
		if (p.life > p.max) smoke.splice(i, 1);
	}

	speedLabel.textContent = Math.round(car.v * 0.12);
	return tg;
}

// ---------- drawing ----------
function drawSky() {
	const img = images.sky;
	const shift = (camY - camY0) * 0.04;
	const scale = Math.max(VW / img.width, (VH * 1.15) / img.height);
	const w = img.width * scale, h = img.height * scale;
	ctx.drawImage(img, (VW - w) / 2, (VH - h) / 2 - shift, w, h);
}

function drawCity() {
	// two rows of buildings: far (hazy, slow) and near (clearer, a bit faster)
	const ky = 0.25, bottom = HILLS_BASE() + 95 - (camY - camY0) * ky;   // base hidden behind the hills
	for (const [layer, k, size] of [[cityFar, 0.05, 0.55], [cityNear, 0.10, 0.7]]) {   // smaller = further away
		const w = layer.width / 2 * size, h = layer.height / 2 * size;
		const off = -((camX * k) % w);
		for (let x = off - w; x < VW; x += w) ctx.drawImage(layer, x, bottom - h, w, h);
	}
}

function drawLayer(k, baseY, f, color, snow = 0.85) {
	const dy = (camY - camY0) * k;
	ctx.beginPath();
	ctx.moveTo(-10, VH + 10);
	for (let sx = -10; sx <= VW + 10; sx += 10) ctx.lineTo(sx, baseY - f(camX * k + sx) - dy);
	ctx.lineTo(VW + 10, VH + 10);
	ctx.closePath();
	ctx.fillStyle = color; ctx.fill();
	snowOver(snow);
}

// whitens the shape just filled, depending on how much snow has settled
function snowOver(amount) {
	if (weather.cover <= 0.01 || !amount) return;
	ctx.fillStyle = `rgba(238,243,248,${weather.cover * amount})`;
	ctx.fill();
}

const HILLS_BASE = () => VH * 0.50;
function drawHills() {
	// solid, hazy green hills in front of the city's base (far away, so lighter and bluish)
	drawLayer(0.25, HILLS_BASE(),
		x => 45 * Math.sin(x * 0.0013 + 1) + 28 * Math.sin(x * 0.0033 + 0.4) + 10 * Math.sin(x * 0.008), '#93b08f');
}

function drawTrees() {
	const k = 0.5, dy = (camY - camY0) * k;
	const g = x => VH * 0.54 - 22 * Math.sin(x * 0.002 + 2) - dy;
	drawLayer(k, VH * 0.54, x => 22 * Math.sin(x * 0.002 + 2), '#6a9a5a');
	const step = 55, start = Math.floor((camX * k - 120) / step);
	for (let i = start; i * step < camX * k + VW + 120; i++) {
		if (rand(i) < 0.25) continue;
		const wx = i * step + rand(i + 9) * 40;
		const h = 55 + rand(i + 3) * 60;
		drawTree(treeSprites[Math.floor(rand(i + 5) * treeSprites.length)], wx - camX * k, g(wx) + 3, h, 0.12);
	}
}

// draws one tree sprite standing on (x, baseY); `haze` fades far trees into the sky
function drawTree(img, x, baseY, h, haze) {
	const w = h * img.width / img.height;
	ctx.drawImage(img, x - w / 2, baseY - h, w, h);
	if (weather.cover > 0.01) { ctx.globalAlpha = weather.cover * 0.85; ctx.drawImage(img.snow, x - w / 2, baseY - h, w, h); ctx.globalAlpha = 1; }
	if (haze) { ctx.globalAlpha = haze; ctx.drawImage(img.haze, x - w / 2, baseY - h, w, h); ctx.globalAlpha = 1; }
}

// ---------- natural-looking trees and buildings, drawn once into images at start ----------
let treeSprites = [], cityFar, cityNear;

function seeded(seed) {                     // repeatable random numbers
	return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}
function mix(c1, c2, f) {
	return `rgb(${c1.map((v, i) => Math.round(v + (c2[i] - v) * f)).join(',')})`;
}

function makeTree(type, seed) {
	const R = seeded(seed * 97 + 13);
	const c = document.createElement('canvas');
	c.width = 260; c.height = 340;
	const g = c.getContext('2d');
	const cx = 130, ground = 336;
	const dark = [34, 66, 34], light = [150, 196, 96];

	if (type === 'pine') {
		// trunk
		g.fillStyle = '#4a3527'; g.fillRect(cx - 6, ground - 70, 12, 70);
		const levels = 13, top = 20;
		for (let l = 0; l < levels; l++) {
			const f = l / (levels - 1);
			const y = ground - 50 - f * (ground - 50 - top);
			const half = (1 - f) * 95 + 12;
			for (let n = 0; n < 26; n++) {              // needle clumps along each bough
				const side = n % 2 ? 1 : -1, d = R() * half;
				const px = cx + side * d, py = y - 8 + d * 0.28 + R() * 10;
				const lit = 0.35 + (side < 0 ? 0.3 : -0.15) * (d / half) + (1 - f) * -0.1 + R() * 0.2;
				g.fillStyle = mix([22, 52, 30], [96, 140, 72], Math.max(0, Math.min(1, lit)));
				g.beginPath(); g.ellipse(px, py, 10 + R() * 9, 5 + R() * 4, side * 0.35, 0, Math.PI * 2); g.fill();
			}
		}
	} else {
		const tall = type === 'poplar';
		const crownY = tall ? 120 : 140, rx = tall ? 52 : 92 + R() * 20, ry = tall ? 112 : 92 + R() * 14;
		// trunk and branches
		g.strokeStyle = '#4e3a2b'; g.lineCap = 'round';
		g.lineWidth = tall ? 10 : 16;
		g.beginPath(); g.moveTo(cx, ground); g.quadraticCurveTo(cx + (R() - 0.5) * 16, ground - 90, cx, crownY + 20); g.stroke();
		g.lineWidth = 6;
		for (let b = 0; b < 5; b++) {
			const by = crownY + 40 + R() * 70, dir = b % 2 ? 1 : -1;
			g.beginPath(); g.moveTo(cx, by); g.quadraticCurveTo(cx + dir * rx * 0.3, by - 30, cx + dir * rx * (0.45 + R() * 0.3), by - 50 - R() * 30); g.stroke();
		}
		// leaves: lots of small clumps; the upper-left side is sunlit, the lower-right is in shade
		const blobs = [];
		const clusters = tall ? 5 : 7;
		const centres = [];
		for (let k = 0; k < clusters; k++) {
			const a = R() * Math.PI * 2, d = Math.sqrt(R()) * 0.55;
			centres.push([cx + Math.cos(a) * rx * d, crownY + Math.sin(a) * ry * d, 0.45 + R() * 0.25]);
		}
		for (let n = 0; n < (tall ? 260 : 420); n++) {
			const [ccx, ccy, cs] = centres[n % clusters];
			const a = R() * Math.PI * 2, d = Math.sqrt(R());
			const x = ccx + Math.cos(a) * rx * cs * d, y = ccy + Math.sin(a) * ry * cs * d;
			const nx = (x - cx) / rx, ny = (y - crownY) / ry;
			if (nx * nx + ny * ny > 1.05) continue;
			const lit = 0.5 - 0.35 * nx - 0.45 * ny + (d - 0.5) * 0.25 + (R() - 0.5) * 0.3;
			blobs.push([x, y, 5 + R() * 9, Math.max(0, Math.min(1, lit))]);
		}
		blobs.sort((p, q) => p[3] - q[3]);          // shadows first, highlights on top
		for (const [x, y, r, lit] of blobs) {
			g.fillStyle = mix(dark, light, lit);
			g.beginPath(); g.ellipse(x, y, r * 1.2, r, R() * 3, 0, Math.PI * 2); g.fill();
		}
	}
	// a pale copy used to fade distant trees into the haze
	const hz = document.createElement('canvas'); hz.width = c.width; hz.height = c.height;
	const hg = hz.getContext('2d'); hg.drawImage(c, 0, 0);
	hg.globalCompositeOperation = 'source-in'; hg.fillStyle = '#b8cfdc'; hg.fillRect(0, 0, c.width, c.height);
	c.haze = hz;
	// a snow-covered copy: white on top, thinning out lower down, in patches
	const sn = document.createElement('canvas'); sn.width = c.width; sn.height = c.height;
	const sg = sn.getContext('2d'); sg.drawImage(c, 0, 0);
	sg.globalCompositeOperation = 'source-atop';
	const sgr = sg.createLinearGradient(0, 0, 0, c.height);
	sgr.addColorStop(0, 'rgba(245,248,252,0.9)'); sgr.addColorStop(0.75, 'rgba(245,248,252,0.45)'); sgr.addColorStop(1, 'rgba(245,248,252,0.1)');
	sg.fillStyle = sgr; sg.fillRect(0, 0, c.width, c.height);
	sg.fillStyle = 'rgba(255,255,255,0.8)';
	for (let i = 0; i < 160; i++) { sg.beginPath(); sg.ellipse(R() * c.width, R() * c.height * 0.85, 4 + R() * 8, 2 + R() * 3, 0, 0, Math.PI * 2); sg.fill(); }
	c.snow = sn;
	return c;
}

function makeCity(seed, width, height, minH, maxH, haze) {
	const R = seeded(seed);
	const c = document.createElement('canvas');
	c.width = width * 2; c.height = height * 2;
	const g = c.getContext('2d');
	g.scale(2, 2);
	const styles = [
		{ base: [86, 112, 134], top: [142, 170, 192], win: 'rgba(200,228,245,', glass: true },    // blue glass
		{ base: [70, 84, 96],   top: [120, 138, 152], win: 'rgba(180,210,230,', glass: true },    // dark glass
		{ base: [150, 144, 132],top: [196, 190, 176], win: 'rgba(60,72,86,',    glass: false },   // concrete
		{ base: [128, 96, 82],  top: [168, 132, 112], win: 'rgba(50,58,70,',    glass: false },   // brick
		{ base: [176, 172, 166],top: [222, 220, 214], win: 'rgba(70,90,110,',   glass: false },   // white stone
	];
	let x = 0;
	while (x < width) {
		let bw = 40 + R() * 90;
		if (width - x < 140) bw = width - x;
		const tower = R() < 0.18;
		const bh = tower ? maxH * (0.8 + R() * 0.2) : minH + R() * (maxH - minH) * 0.7;
		const st = styles[Math.floor(R() * styles.length)];
		const bx = x + 2, by = height - bh, w = bw - 4;
		// facade with light from the left
		const grd = g.createLinearGradient(bx, 0, bx + w, 0);
		grd.addColorStop(0, mix(st.top, st.base, 0.2)); grd.addColorStop(0.65, mix(st.top, st.base, 0.6)); grd.addColorStop(1, mix(st.base, [30, 36, 44], 0.35));
		g.fillStyle = grd; g.fillRect(bx, by, w, bh);
		// windows
		const cw = 7 + Math.floor(R() * 4), rh = st.glass ? 9 : 12;
		for (let wy = by + 8; wy < height - 10; wy += rh) {
			if (st.glass) {
				g.fillStyle = st.win + (0.08 + R() * 0.12) + ')'; g.fillRect(bx + 3, wy, w - 6, 1.5);   // floor lines on glass
			} else {
				for (let wx = bx + 4; wx < bx + w - 6; wx += cw) {
					g.fillStyle = st.win + (0.45 + R() * 0.45) + ')';
					g.fillRect(wx, wy, cw - 3.5, rh - 5);
				}
			}
		}
		if (st.glass) {      // sky reflection streak
			const rg = g.createLinearGradient(bx, by, bx + w, by + bh);
			rg.addColorStop(0, 'rgba(255,255,255,0)'); rg.addColorStop(0.45, 'rgba(255,255,255,0.18)'); rg.addColorStop(0.55, 'rgba(255,255,255,0)');
			g.fillStyle = rg; g.fillRect(bx, by, w, bh);
		}
		// rooftop details
		const roll = R();
		g.fillStyle = mix(st.base, [40, 44, 50], 0.4);
		if (roll < 0.25 && w > 50) {            // stepped top
			g.fillRect(bx + w * 0.15, by - 18, w * 0.7, 18);
			g.fillRect(bx + w * 0.3, by - 32, w * 0.4, 14);
		} else if (roll < 0.45) {               // antenna
			g.fillRect(bx + w * 0.5 - 1, by - 40, 2, 40);
			g.fillRect(bx + w * 0.3, by - 8, w * 0.4, 8);
		} else if (roll < 0.65) {               // water tank / plant room
			g.fillRect(bx + w * 0.6, by - 14, 16, 14);
			g.fillRect(bx + w * 0.15, by - 7, w * 0.3, 7);
		} else if (roll < 0.75 && tower) {      // spire
			g.beginPath(); g.moveTo(bx + w * 0.2, by); g.lineTo(bx + w * 0.5, by - 50); g.lineTo(bx + w * 0.8, by); g.fill();
		}
		g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(bx, by, w, 2);   // parapet edge
		x += bw;
	}
	// atmospheric haze so distant buildings blend into the sky
	g.globalCompositeOperation = 'source-atop';
	const hz = g.createLinearGradient(0, 0, 0, height);
	hz.addColorStop(0, `rgba(205,222,235,${haze})`); hz.addColorStop(1, `rgba(205,222,235,${haze * 0.6})`);
	g.fillStyle = hz; g.fillRect(0, 0, width, height);
	return c;
}

function makeScenery() {
	const types = ['broad', 'broad', 'broad', 'broad', 'pine', 'pine', 'poplar', 'broad'];
	treeSprites = types.map((t, i) => makeTree(t, i + 1));
	cityFar  = makeCity(7,  2600, 420, 170, 400, 0.6);
	cityNear = makeCity(19, 2200, 360, 150, 330, 0.35);
}

// follows the road curve: draws a line `offset` below the road's top edge from world x a to b
function roadPath(a, b, offset, step = 8) {
	// works left-to-right (step > 0) or right-to-left (step < 0)
	ctx.lineTo(a - camX, roadTop(a) + offset - camY);
	for (let x = a + step; step > 0 ? x < b : x > b; x += step) ctx.lineTo(x - camX, roadTop(x) + offset - camY);
	ctx.lineTo(b - camX, roadTop(b) + offset - camY);
}

function drawRoad() {
	const a = camX - 20, b = camX + VW + 20;

	// grass verge behind the road
	ctx.beginPath(); roadPath(a, b, -16); roadPath(b, a, 2, -8);
	ctx.fillStyle = '#79a85a'; ctx.fill();
	snowOver(0.9);

	// big trees along the far side of the road
	const tStep = 260;
	for (let i = Math.floor((a - 200) / tStep); i * tStep < b + 200; i++) {
		if (rand(i + 300) < 0.45) continue;
		const x = i * tStep + rand(i + 310) * 120;
		drawTree(treeSprites[Math.floor(rand(i + 320) * treeSprites.length)], x - camX, roadTop(x) - 6 - camY, 170 + rand(i + 330) * 90, 0);
	}

	// lamp posts on the far side
	const gap = 560;
	for (let x = Math.floor(a / gap) * gap; x < b + gap; x += gap) {
		const sx = x - camX, by = roadTop(x) - 2 - camY;
		ctx.fillStyle = '#5c6168';
		ctx.fillRect(sx - 3, by - 175, 6, 175);
		ctx.fillRect(sx - 3, by - 175, 46, 5);
		ctx.fillStyle = '#e9edf1';
		ctx.fillRect(sx + 32, by - 172, 16, 6);
	}

	// embankment below the road
	ctx.beginPath(); roadPath(a, b, ROAD_THICK - 2);
	ctx.lineTo(b - camX, VH + 20); ctx.lineTo(a - camX, VH + 20); ctx.closePath();
	const grd = ctx.createLinearGradient(0, VH * 0.6, 0, VH);
	grd.addColorStop(0, '#6d9a4c'); grd.addColorStop(1, '#3f6330');
	ctx.fillStyle = grd; ctx.fill();
	snowOver(0.88);

	// asphalt (texture scrolls with the road)
	ctx.beginPath(); roadPath(a, b, 0); roadPath(b, a, ROAD_THICK, -8); ctx.closePath();
	asphalt.setTransform(new DOMMatrix().translate(-camX % 256, -camY % 256));
	ctx.fillStyle = asphalt; ctx.fill();

	// shading: darker at the far edge, lighter near
	ctx.save(); ctx.clip();
	ctx.globalAlpha = 0.25;
	for (let i = 0; i < 4; i++) {
		ctx.beginPath(); roadPath(a, b, i * 12); roadPath(b, a, i * 12 + 12, -8);
		ctx.fillStyle = '#000'; ctx.globalAlpha = 0.18 - i * 0.04; ctx.fill();
	}
	ctx.restore();
	ctx.globalAlpha = 1;

	// edge lines and dashed centre line, all bending with the road
	ctx.lineCap = 'butt';
	ctx.strokeStyle = '#d9d9d9'; ctx.lineWidth = 4;
	ctx.beginPath(); roadPath(a, b, 6); ctx.stroke();
	ctx.strokeStyle = '#f2f2f2'; ctx.lineWidth = 5;
	ctx.beginPath(); roadPath(a, b, ROAD_THICK - 12); ctx.stroke();
	ctx.strokeStyle = '#f5f5f0'; ctx.lineWidth = 5;
	ctx.beginPath();
	const dash = 70, space = 60, period = dash + space;
	for (let x = Math.floor(a / period) * period; x < b; x += period) { ctx.moveTo(x - camX, roadTop(x) + LANE_LINE - camY); roadPath(x, x + dash, LANE_LINE, 10); }
	ctx.stroke();

	// curb edge where road meets embankment
	ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 3;
	ctx.beginPath(); roadPath(a, b, ROAD_THICK); ctx.stroke();
}

function drawSmoke() {
	for (const p of smoke) {
		const f = p.life / p.max;
		const r = 3 + f * 20, x = p.x - camX, y = p.y - camY;
		const g = ctx.createRadialGradient(x, y, 0, x, y, r);
		g.addColorStop(0, `rgba(210,210,215,${0.16 * (1 - f)})`); g.addColorStop(1, 'rgba(210,210,215,0)');
		ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
	}
}

function drawCar(tg) {
	const b = car.body;
	const bx = tg.x - camX, by = b.y - camY;

	// soft shadow on the road under the car
	const sx = (car.x + (BACK_WHEEL.x + FRONT_WHEEL.x) / 2) - camX;
	const sy = contactY(car.x) - camY;
	ctx.save();
	ctx.translate(sx, sy); ctx.rotate(tg.a); ctx.scale(1, 0.07);
	const sh = ctx.createRadialGradient(0, 0, 0, 0, 0, 185);
	sh.addColorStop(0, 'rgba(0,0,0,0.5)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
	ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(0, 0, 185, 0, Math.PI * 2); ctx.fill();
	ctx.restore();

	drawSmoke();

	// body (vibrates slightly with speed)
	const vib = (Math.sin(t * 53) + Math.sin(t * 37.3)) * 0.3 * (car.v / 600);
	ctx.save();
	ctx.translate(bx, by + vib); ctx.rotate(b.a);
	ctx.drawImage(images.car, -CAR_W / 2, -CAR_H / 2, CAR_W, CAR_H);
	// low beam shows up in snow, rain and fog; the dipper adds the high beam
	const hx = 216, hy = -8;
	const beam = Math.max(weather.snow, weather.rain, weather.fog);
	if (beam > 0.02) {
		const bg = ctx.createLinearGradient(hx, 0, hx + 520, 0);
		bg.addColorStop(0, `rgba(255,250,225,${0.45 * beam})`); bg.addColorStop(1, 'rgba(255,250,225,0)');
		ctx.fillStyle = bg;
		ctx.beginPath(); ctx.moveTo(hx, hy - 7); ctx.lineTo(hx + 520, hy - 60); ctx.lineTo(hx + 520, hy + 75); ctx.lineTo(hx, hy + 7); ctx.fill();
	}
	if (dipper.level > 0.02) {
		const hb = dipper.level;
		// long, raised high beam
		const g2 = ctx.createLinearGradient(hx, 0, hx + 950, 0);
		g2.addColorStop(0, `rgba(255,252,235,${0.6 * hb})`); g2.addColorStop(0.5, `rgba(255,252,235,${0.22 * hb})`); g2.addColorStop(1, 'rgba(255,252,235,0)');
		ctx.fillStyle = g2;
		ctx.beginPath(); ctx.moveTo(hx, hy - 9); ctx.lineTo(hx + 950, hy - 150); ctx.lineTo(hx + 950, hy + 95); ctx.lineTo(hx, hy + 9); ctx.fill();
		// bright glare around the lamp
		ctx.globalCompositeOperation = 'lighter';
		const glare = ctx.createRadialGradient(hx, hy, 0, hx, hy, 70);
		glare.addColorStop(0, `rgba(255,255,245,${0.95 * hb})`); glare.addColorStop(0.25, `rgba(255,250,220,${0.45 * hb})`); glare.addColorStop(1, 'rgba(255,250,220,0)');
		ctx.fillStyle = glare; ctx.beginPath(); ctx.arc(hx, hy, 70, 0, Math.PI * 2); ctx.fill();
		// horizontal lens flare streak
		ctx.fillStyle = `rgba(255,255,240,${0.35 * hb})`;
		ctx.beginPath(); ctx.ellipse(hx, hy, 120 * hb, 2.5, 0, 0, Math.PI * 2); ctx.fill();
		ctx.globalCompositeOperation = 'source-over';
	}
	ctx.restore();

	// wheels sit on the road on their own, and spin to match the speed
	const blur = car.v > 450 ? 'blur(0.6px)' : 'none';
	for (const [wx, wy] of [[car.x + BACK_WHEEL.x, tg.yb], [car.x + FRONT_WHEEL.x, tg.yf]]) {
		ctx.save();
		ctx.translate(wx - camX, wy - camY); ctx.rotate(car.wheelRot);
		ctx.filter = blur;
		ctx.drawImage(images.wheel, -WHEEL_R, -WHEEL_R, WHEEL_R * 2, WHEEL_R * 2);
		ctx.restore();
	}
}

function drawForeground() {
	// bushes close to the viewer move faster than the road (parallax)
	const k = 1.4, step = 160;
	const start = Math.floor((camX * k - 200) / step);
	ctx.filter = 'blur(2px)';
	for (let i = start; i * step < camX * k + VW + 200; i++) {
		if (rand(i + 50) < 0.55) continue;
		const sx = i * step + rand(i + 60) * 80 - camX * k;
		const size = 30 + rand(i + 70) * 45;
		const by = VH + 12;
		ctx.fillStyle = rand(i + 80) > 0.5 ? '#2f5226' : '#3a6230';
		ctx.beginPath();
		ctx.arc(sx, by - size * 0.4, size * 0.6, 0, Math.PI * 2);
		ctx.arc(sx - size * 0.55, by - size * 0.15, size * 0.45, 0, Math.PI * 2);
		ctx.arc(sx + size * 0.55, by - size * 0.15, size * 0.45, 0, Math.PI * 2);
		ctx.fill();
		snowOver(0.7);
	}
	ctx.filter = 'none';
}

// ---------- weather: clear, snow, rain, fog ----------
const weather = {
	type: 'snow',            // what the buttons chose
	snow: 1, rain: 0, fog: 0, // current strength of each (they fade in and out smoothly)
	cover: 0.5,              // how much snow has settled on the ground (0 - 1)
};
const flakes = [], drops = [];
for (let i = 0; i < 650; i++) flakes.push({ x: Math.random(), y: Math.random(), z: Math.random(), p: Math.random() * 6.28 });
for (let i = 0; i < 450; i++) drops.push({ x: Math.random(), y: Math.random(), z: Math.random() });

function setWeather(type) {
	weather.type = type;
	document.querySelectorAll('.weather button').forEach(b => b.classList.toggle('on', b.dataset.w === type));
}

function updateWeather(dt) {
	const toward = (v, target, speed) => v + Math.sign(target - v) * Math.min(Math.abs(target - v), speed * dt);
	weather.snow = toward(weather.snow, weather.type === 'snow' ? 1 : 0, 0.35);
	weather.rain = toward(weather.rain, weather.type === 'rain' ? 1 : 0, 0.4);
	weather.fog  = toward(weather.fog,  weather.type === 'fog'  ? 1 : 0, 0.3);
	// snow settles slowly while it snows, and melts slowly otherwise (faster in rain)
	if (weather.snow > 0.5) weather.cover = Math.min(1, weather.cover + dt / 30);
	else weather.cover = Math.max(0, weather.cover - dt / (weather.rain > 0.5 ? 10 : 25));

	// flakes and drops live in screen space; the truck's speed makes them stream backwards
	const wind = car.v / 600;
	for (const f of flakes) {
		const depth = 0.3 + f.z * 0.7;
		f.y += (0.05 + 0.09 * depth) * dt;
		f.x += (-0.06 * wind * depth + 0.015 * Math.sin(t * 1.3 + f.p)) * dt;
		if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
		if (f.x < -0.02) f.x += 1.04; if (f.x > 1.02) f.x -= 1.04;
	}
	for (const d of drops) {
		d.y += (1.4 + d.z) * dt;
		d.x -= (0.25 + 0.2 * wind) * dt * (0.5 + d.z);
		if (d.y > 1.05) { d.y = -0.05; d.x = Math.random() * 1.2; }
		if (d.x < -0.05) d.x += 1.1;
	}
}

// grey sky in bad weather (drawn just after the sky)
function drawSkyTint() {
	const a = Math.max(weather.snow * 0.42, weather.rain * 0.55, weather.fog * 0.35);
	if (a < 0.01) return;
	const g = ctx.createLinearGradient(0, 0, 0, VH);
	g.addColorStop(0, `rgba(150,160,172,${a})`); g.addColorStop(1, `rgba(200,206,214,${a})`);
	ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
}

// mist over the far scenery so it fades into the distance
function drawDistanceHaze() {
	const a = weather.fog * 0.6 + weather.snow * 0.22 + weather.rain * 0.18;
	if (a < 0.01) return;
	ctx.fillStyle = `rgba(214,222,230,${a})`;
	ctx.fillRect(0, 0, VW, VH);
}

function drawPrecipitation() {
	if (weather.fog > 0.01) {                    // light fog drifting in front of everything
		ctx.fillStyle = `rgba(220,226,232,${weather.fog * 0.28})`;
		ctx.fillRect(0, 0, VW, VH);
	}
	const nFlakes = Math.floor(flakes.length * weather.snow);
	if (nFlakes) {
		ctx.fillStyle = '#fff';
		for (let i = 0; i < nFlakes; i++) {
			const f = flakes[i], r = 0.8 + f.z * f.z * 3.2;
			ctx.globalAlpha = 0.55 + f.z * 0.45;
			ctx.beginPath(); ctx.arc(f.x * VW, f.y * VH, r, 0, Math.PI * 2); ctx.fill();
		}
		ctx.globalAlpha = 1;
	}
	const nDrops = Math.floor(drops.length * weather.rain);
	if (nDrops) {
		ctx.strokeStyle = 'rgba(215,225,240,0.55)'; ctx.lineCap = 'round';
		for (let i = 0; i < nDrops; i++) {
			const d = drops[i], len = 14 + d.z * 22;
			ctx.lineWidth = 0.8 + d.z * 1.2;
			ctx.beginPath(); ctx.moveTo(d.x * VW, d.y * VH); ctx.lineTo(d.x * VW + len * 0.28, d.y * VH - len); ctx.stroke();
		}
	}
}

document.querySelectorAll('.weather button').forEach(b => b.addEventListener('click', () => setWeather(b.dataset.w)));
document.addEventListener('keydown', e => {      // W cycles the weather
	if (e.code !== 'KeyW') return;
	const order = ['clear', 'snow', 'rain', 'fog'];
	setWeather(order[(order.indexOf(weather.type) + 1) % order.length]);
});

// ---------- dipper (high-beam flash) ----------
// tap the button or D = two quick flashes; hold = high beam stays on until released
const dipper = { held: false, flash: 0, level: 0, downAt: 0 };
const dipperBtn = document.getElementById('dipperBtn');

function dipperDown() {
	if (dipper.held) return;
	dipper.held = true; dipper.downAt = performance.now();
	dipperBtn.classList.add('on');
}
function dipperUp() {
	if (!dipper.held) return;
	dipper.held = false;
	dipperBtn.classList.remove('on');
	if (performance.now() - dipper.downAt < 250) dipper.flash = 0.75;   // quick tap: flash-flash
}
function updateDipper(dt) {
	let on = dipper.held;
	if (dipper.flash > 0) {
		dipper.flash -= dt;
		const ft = 0.75 - dipper.flash;                 // on, off, on, off
		on = on || (ft < 0.18) || (ft > 0.33 && ft < 0.51);
	}
	dipper.level += ((on ? 1 : 0) - dipper.level) * Math.min(1, dt * 30);   // lamps switch fast
}
dipperBtn.addEventListener('pointerdown', e => { e.preventDefault(); dipperBtn.setPointerCapture(e.pointerId); dipperDown(); });
dipperBtn.addEventListener('pointerup', dipperUp);
dipperBtn.addEventListener('pointercancel', dipperUp);
document.addEventListener('keydown', e => { if (e.code === 'KeyD' && !e.repeat) dipperDown(); });
document.addEventListener('keyup', e => { if (e.code === 'KeyD') dipperUp(); });

// ---------- main loop ----------
let last = 0;
function frame(now) {
	const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
	last = now;
	const tg = update(dt);
	updateWeather(dt);
	updateDipper(dt);

	ctx.setTransform(DPR * S, 0, 0, DPR * S, 0, 0);
	drawSky();
	drawSkyTint();
	drawCity();
	drawHills();
	drawTrees();
	drawDistanceHaze();
	drawRoad();
	drawCar(tg);
	drawForeground();
	drawPrecipitation();

	requestAnimationFrame(frame);
}

function start() {
	resize();
	makeAsphalt();
	makeScenery();
	const tg = bodyTarget();
	car.body.y = tg.y; car.body.a = tg.a;
	camX = car.x - VW * 0.40;
	camY = camY0 = contactY(car.x) - VH * 0.76;
	requestAnimationFrame(t0 => { last = t0; requestAnimationFrame(frame); });
}

let loaded = 0;
for (const [key, src] of Object.entries(files)) {
	const img = new Image();
	img.onload = () => { if (++loaded === Object.keys(files).length) start(); };
	img.src = src;
	images[key] = img;
}
