import { ARENA_HEIGHT, ARENA_WIDTH } from '../data/missions';
import { FRAMES, WEAPONS } from '../data/parts';
import { computeStats } from './stats';
import { getEffectiveSpreadRad, type DryFireSim } from './physics';
import type { BattleState, DroneEntity, FrameShape, Loadout } from './types';

function tracePolygon(
  ctx: CanvasRenderingContext2D,
  shape: FrameShape,
  radius: number,
): void {
  ctx.beginPath();
  if (shape === 'diamond') {
    ctx.moveTo(radius * 1.25, 0);
    ctx.lineTo(-radius * 0.35, radius * 0.88);
    ctx.lineTo(-radius * 0.95, 0);
    ctx.lineTo(-radius * 0.35, -radius * 0.88);
  } else if (shape === 'oct') {
    const sides = 8;
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides + Math.PI / 8;
      const px = Math.cos(a) * radius;
      const py = Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  } else {
    // hex
    const sides = 6;
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides;
      const px = Math.cos(a) * radius;
      const py = Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
}

function drawDroneBody(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  shape: FrameShape,
  radius: number,
  teamColor: string,
  fillColor: string,
  weaponColor: string,
  stability: number,
  thrustIntensity: number,
  rcsLeft: number,
  rcsRight: number,
  muzzleFlash: number,
  hitFlash: number,
): void {
  ctx.save();
  ctx.translate(x, y);

  // 安定度低下時の機体微振動ビジュアル
  if (stability < 70) {
    const shake = ((70 - stability) / 70) * 1.6;
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  }

  ctx.rotate(angle);

  // 推進ダクトジェット（後方）
  if (thrustIntensity > 0.08) {
    const jetLen = 7 + thrustIntensity * 12 + Math.random() * 3;
    ctx.fillStyle = teamColor;
    ctx.globalAlpha = 0.48;
    ctx.beginPath();
    ctx.moveTo(-radius * 0.8, -5);
    ctx.lineTo(-radius * 0.8 - jetLen, 0);
    ctx.lineTo(-radius * 0.8, 5);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // RCS姿勢制御ガス噴射
  if (rcsLeft > 0.1) {
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 2;
    ctx.globalAlpha = rcsLeft * 0.8;
    ctx.beginPath();
    ctx.moveTo(radius * 0.35, -radius * 0.75);
    ctx.lineTo(radius * 0.35, -radius * 0.75 - 8 * rcsLeft);
    ctx.stroke();
  }
  if (rcsRight > 0.1) {
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 2;
    ctx.globalAlpha = rcsRight * 0.8;
    ctx.beginPath();
    ctx.moveTo(radius * 0.35, radius * 0.75);
    ctx.lineTo(radius * 0.35, radius * 0.75 + 8 * rcsRight);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // 武装バレル
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = weaponColor;
  ctx.lineWidth = 1.4;
  ctx.fillRect(radius * 0.3, -3, radius * 0.95, 6);
  ctx.strokeRect(radius * 0.3, -3, radius * 0.95, 6);

  // マズルフラッシュ
  if (muzzleFlash > 0) {
    ctx.fillStyle = weaponColor;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(radius * 1.38, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 機体フレーム本体
  tracePolygon(ctx, shape, radius);
  ctx.fillStyle = hitFlash > 0 ? '#f8fafc' : fillColor;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = teamColor;
  ctx.stroke();

  // 前方センサーアイ
  ctx.fillStyle = teamColor;
  ctx.beginPath();
  ctx.arc(radius * 0.42, 0, 2.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawDroneOverheadStatus(
  ctx: CanvasRenderingContext2D,
  drone: DroneEntity,
  isLocked: boolean,
): void {
  const barW = 34;
  const bx = drone.x - barW * 0.5;
  const by = drone.y - drone.stats.frameRadius - 15;

  // ロックオンレティクル
  if (isLocked) {
    ctx.save();
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.6;
    const rr = drone.stats.frameRadius + 8;
    const corner = 6;
    ctx.beginPath();
    ctx.moveTo(drone.x - rr, drone.y - rr + corner);
    ctx.lineTo(drone.x - rr, drone.y - rr);
    ctx.lineTo(drone.x - rr + corner, drone.y - rr);
    ctx.moveTo(drone.x + rr - corner, drone.y - rr);
    ctx.lineTo(drone.x + rr, drone.y - rr);
    ctx.lineTo(drone.x + rr, drone.y - rr + corner);
    ctx.moveTo(drone.x - rr, drone.y + rr - corner);
    ctx.lineTo(drone.x - rr, drone.y + rr);
    ctx.lineTo(drone.x - rr + corner, drone.y + rr);
    ctx.moveTo(drone.x + rr - corner, drone.y + rr);
    ctx.lineTo(drone.x + rr, drone.y + rr);
    ctx.lineTo(drone.x + rr, drone.y + rr - corner);
    ctx.stroke();
    ctx.restore();
  }

  // コールサイン
  ctx.fillStyle = drone.team === 'player' ? '#67e8f9' : '#fca5a5';
  ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(drone.callsign, drone.x, by - 3);

  // HPバー
  const hpRatio = Math.max(0, drone.hp / drone.maxHp);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(bx, by, barW, 4);
  ctx.fillStyle = drone.team === 'player' ? '#34d399' : '#fb7185';
  ctx.fillRect(bx, by, barW * hpRatio, 4);

  // 安定度ミニバー
  const stabRatio = Math.max(0, drone.stability / 100);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(bx, by + 5, barW, 2.5);
  ctx.fillStyle =
    drone.stability >= 70
      ? '#22d3ee'
      : drone.stability >= 45
        ? '#f59e0b'
        : '#ef4444';
  ctx.fillRect(bx, by + 5, barW * stabRatio, 2.5);
}

export function canvasPointToArena(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const scale = Math.min(rect.width / ARENA_WIDTH, rect.height / ARENA_HEIGHT);
  const drawW = ARENA_WIDTH * scale;
  const drawH = ARENA_HEIGHT * scale;
  const offX = (rect.width - drawW) * 0.5;
  const offY = (rect.height - drawH) * 0.5;
  return {
    x: (sx - offX) / scale,
    y: (sy - offY) / scale,
  };
}

export function renderBattleCanvas(
  ctx: CanvasRenderingContext2D,
  state: BattleState,
  cssWidth: number,
  cssHeight: number,
): void {
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  ctx.fillStyle = '#090e14';
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  const scale = Math.min(cssWidth / ARENA_WIDTH, cssHeight / ARENA_HEIGHT);
  const offX = (cssWidth - ARENA_WIDTH * scale) * 0.5;
  const offY = (cssHeight - ARENA_HEIGHT * scale) * 0.5;

  ctx.save();
  ctx.translate(offX, offY);
  ctx.scale(scale, scale);

  // アリーナ床＆グリッド
  ctx.fillStyle = '#0d141d';
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  const grid = 40;
  for (let gx = grid; gx < ARENA_WIDTH; gx += grid) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, ARENA_HEIGHT);
    ctx.stroke();
  }
  for (let gy = grid; gy < ARENA_HEIGHT; gy += grid) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(ARENA_WIDTH, gy);
    ctx.stroke();
  }

  // 試験区画ステンシル
  ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('TEST SECTOR // ARENA-04', 14, 22);
  ctx.textAlign = 'right';
  ctx.fillText(`${state.mission.id.toUpperCase()}`, ARENA_WIDTH - 14, 22);

  // アリーナ境界枠
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, ARENA_WIDTH - 3, ARENA_HEIGHT - 3);

  // 遮蔽ブロック
  for (const cover of state.mission.covers) {
    ctx.fillStyle = '#172230';
    ctx.fillRect(cover.x, cover.y, cover.w, cover.h);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(cover.x, cover.y, cover.w, cover.h);

    // 警戒アンバーライン
    ctx.fillStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.fillRect(cover.x, cover.y, cover.w, 3);
    ctx.fillRect(cover.x, cover.y + cover.h - 3, cover.w, 3);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(cover.label, cover.x + cover.w * 0.5, cover.y + cover.h * 0.5 + 3);
  }

  // 自機のライブ射界散布コーン（姿勢安定度の視認化）
  const player = state.drones.find((d) => d.team === 'player');
  if (player && player.alive) {
    const spread = getEffectiveSpreadRad(player);
    const coneLen = Math.min(player.weapon.maxRange, 280);
    const a1 = player.angle + player.aimJitterOffset - spread;
    const a2 = player.angle + player.aimJitterOffset + spread;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.arc(player.x, player.y, coneLen, a1, a2);
    ctx.closePath();
    ctx.fillStyle =
      player.stability >= 70
        ? 'rgba(34, 211, 238, 0.08)'
        : player.stability >= 45
          ? 'rgba(245, 158, 11, 0.13)'
          : 'rgba(239, 68, 68, 0.16)';
    ctx.fill();
    ctx.strokeStyle =
      player.stability >= 70
        ? 'rgba(34, 211, 238, 0.28)'
        : player.stability >= 45
          ? 'rgba(245, 158, 11, 0.4)'
          : 'rgba(239, 68, 68, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // 弾丸描画
  for (const proj of state.projectiles) {
    ctx.strokeStyle = proj.color;
    ctx.lineWidth = proj.radius * 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(proj.prevX, proj.prevY);
    ctx.lineTo(proj.x, proj.y);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, proj.radius * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }

  // 機体描画
  const playerTargetId = player?.targetId ?? null;
  for (const drone of state.drones) {
    if (!drone.alive) continue;
    const teamColor = drone.team === 'player' ? '#22d3ee' : '#fb7185';
    const fillColor = drone.team === 'player' ? '#132a3a' : '#2f1620';
    drawDroneBody(
      ctx,
      drone.x,
      drone.y,
      drone.angle,
      drone.stats.frameShape,
      drone.stats.frameRadius,
      teamColor,
      fillColor,
      drone.weapon.color,
      drone.stability,
      drone.thrustIntensity,
      drone.rcsLeftPulse,
      drone.rcsRightPulse,
      drone.muzzleFlash,
      drone.hitFlash,
    );
    drawDroneOverheadStatus(
      ctx,
      drone,
      drone.team === 'enemy' && drone.id === playerTargetId,
    );
  }

  // パーティクル
  for (const p of state.particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 状態コールアウト
  for (const c of state.callouts) {
    const alpha = Math.min(1, (c.life / c.maxLife) * 1.3);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = c.color;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(c.text, c.x, c.y);
    ctx.restore();
  }

  ctx.restore();
}

export function renderPreviewDrone(
  ctx: CanvasRenderingContext2D,
  loadout: Loadout,
  cssWidth: number,
  cssHeight: number,
): void {
  const frame = FRAMES[loadout.frameId];
  const weapon = WEAPONS[loadout.weaponId];
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  ctx.fillStyle = '#0d141d';
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  // 背景ガイド円
  const cx = cssWidth * 0.5;
  const cy = cssHeight * 0.5;
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.min(cssWidth, cssHeight) * 0.36, 0, Math.PI * 2);
  ctx.stroke();

  drawDroneBody(
    ctx,
    cx,
    cy,
    -Math.PI / 5,
    frame.shape,
    frame.radius * 1.35,
    '#22d3ee',
    '#132a3a',
    weapon.color,
    100,
    0.55,
    0,
    0,
    0,
    0,
  );
}

export function renderDryFireCanvas(
  ctx: CanvasRenderingContext2D,
  sim: DryFireSim,
  cssWidth: number,
  cssHeight: number,
): void {
  const stats = computeStats(sim.loadout, sim.control);
  const weapon = WEAPONS[sim.loadout.weaponId];

  ctx.clearRect(0, 0, cssWidth, cssHeight);
  ctx.fillStyle = '#0b1118';
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  // 右側に安定度履歴グラフを描画
  const graphX = cssWidth * 0.44;
  const graphY = 14;
  const graphW = cssWidth - graphX - 12;
  const graphH = cssHeight - 28;

  ctx.fillStyle = '#111a24';
  ctx.fillRect(graphX, graphY, graphW, graphH);
  ctx.strokeStyle = '#233244';
  ctx.lineWidth = 1;
  ctx.strokeRect(graphX, graphY, graphW, graphH);

  // 70%ガイドライン
  const line70Y = graphY + graphH * (1 - 0.7);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(graphX, line70Y);
  ctx.lineTo(graphX + graphW, line70Y);
  ctx.stroke();
  ctx.setLineDash([]);

  // 安定度折れ線
  ctx.strokeStyle = sim.stability >= 70 ? '#22d3ee' : '#f59e0b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  const len = sim.history.length;
  for (let i = 0; i < len; i++) {
    const px = graphX + (i / Math.max(1, len - 1)) * graphW;
    const py = graphY + graphH * (1 - sim.history[i] / 100);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`安定度 ${Math.round(sim.stability)}%`, graphX + 6, graphY + 13);

  // 左側：機体＆ライブ散布コーン
  const cx = cssWidth * 0.21;
  const cy = cssHeight * 0.56;
  const baseRad = (weapon.baseSpreadDeg * Math.PI) / 180;
  const instability = Math.max(0, 1 - sim.stability / 100);
  const spread = baseRad + Math.pow(instability, 1.4) * 0.42 + Math.min(0.24, Math.abs(sim.omega) * 0.085);
  const aimAngle = -Math.PI / 2 + sim.angle;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, 56, aimAngle - spread, aimAngle + spread);
  ctx.closePath();
  ctx.fillStyle = sim.stability >= 70 ? 'rgba(34, 211, 238, 0.18)' : 'rgba(245, 158, 11, 0.24)';
  ctx.fill();
  ctx.restore();

  drawDroneBody(
    ctx,
    cx,
    cy,
    aimAngle,
    stats.frameShape,
    stats.frameRadius * 0.95,
    '#22d3ee',
    '#132a3a',
    weapon.color,
    sim.stability,
    0.2,
    sim.omega > 0.15 ? 0.8 : 0,
    sim.omega < -0.15 ? 0.8 : 0,
    sim.muzzleFlash,
    0,
  );
}
