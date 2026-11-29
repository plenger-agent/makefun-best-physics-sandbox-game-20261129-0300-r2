// Input: the player's hands — mouse for placing, linking, dragging and
// detonating; keyboard for switching tools and firing the rockets.
//
// Everything here talks to the game through a small facade (the methods
// on the object main.js hands over), so this file never reaches into the
// game's guts: it reports "the player clicked here with the plank tool"
// and the game decides what that means. Pointer positions arrive in
// world coordinates, already converted from screen space by the facade.

import { Body, Joint } from './physics.js';
import { TOOLS, toolById } from './tools.js';

export class Input {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.game = game;
    this.hover = { x: -9999, y: -9999 };
    this.dragJoint = null;
    this.dragAnchor = null;
    this.jointFirst = null; // { body, x, y } waiting for a second click
    this.gustStart = null;
    this.gustNow = null;
    this.pointerDown = false;

    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
  }

  toWorld(e) {
    return this.game.toWorld(e.clientX, e.clientY);
  }

  topBodyAt(x, y) {
    const found = this.game.world.bodiesAt(x, y).filter((b) => !b.isStatic);
    return found.length ? found[found.length - 1] : null;
  }

  onMove(e) {
    const p = this.toWorld(e);
    this.hover = p;
    if (this.dragAnchor) {
      this.dragAnchor.x = p.x;
      this.dragAnchor.y = p.y;
    }
    if (this.gustStart) this.gustNow = p;
  }

  onDown(e) {
    this.game.audio.wake();
    const p = this.toWorld(e);
    this.pointerDown = true;
    const tool = toolById(this.game.tool);
    if (tool.spawn) {
      this.game.placePart(tool, p.x, p.y);
      return;
    }
    switch (tool.id) {
      case 'drag': {
        const body = this.topBodyAt(p.x, p.y);
        if (body) this.startDrag(body, p);
        break;
      }
      case 'pin':
      case 'spring':
      case 'rod':
      case 'weld': {
        const body = this.topBodyAt(p.x, p.y);
        if (body) this.clickJoint(tool, body, p);
        break;
      }
      case 'thruster': {
        const body = this.topBodyAt(p.x, p.y);
        if (body) this.game.attachThruster(body);
        break;
      }
      case 'bomb': {
        const body = this.topBodyAt(p.x, p.y);
        if (body && body.tag === 'bomb') this.game.detonateBomb(body);
        else this.game.placeBomb(p.x, p.y);
        break;
      }
      case 'wind': {
        this.gustStart = p;
        this.gustNow = p;
        break;
      }
      case 'erase': {
        const body = this.topBodyAt(p.x, p.y);
        if (body) this.game.eraseBody(body);
        break;
      }
      default:
        break;
    }
  }

  onUp(e) {
    this.pointerDown = false;
    if (this.dragJoint) {
      this.game.world.removeBody(this.dragAnchor);
      this.dragJoint.dead = true;
      this.dragJoint = null;
      this.dragAnchor = null;
    }
    if (this.gustStart && this.gustNow) {
      const dx = this.gustNow.x - this.gustStart.x;
      const dy = this.gustNow.y - this.gustStart.y;
      if (Math.hypot(dx, dy) > 24) this.game.gust(this.gustStart, dx, dy);
      this.gustStart = null;
      this.gustNow = null;
    }
  }

  onWheel(e) {
    e.preventDefault();
    const step = e.deltaY > 0 ? 1 : -1;
    this.game.rotateGhost(step * (e.shiftKey ? 3 : 15));
  }

  /** The mouse joint: a pin from a weightless anchor to the grabbed part. */
  startDrag(body, p) {
    const world = this.game.world;
    this.dragAnchor = new Body({
      shape: 'circle', x: p.x, y: p.y, r: 2, material: 'steel', isStatic: true,
    });
    world.addBody(this.dragAnchor);
    const local = worldPointToLocal(body, p.x, p.y);
    this.dragJoint = new Joint({
      kind: 'pin', a: this.dragAnchor, b: body, ax: 0, ay: 0, bx: local.x, by: local.y,
    });
    world.addJoint(this.dragJoint);
    body.wake();
  }

  /** Joint tools take two clicks: first one end, then the other. */
  clickJoint(tool, body, p) {
    if (!this.jointFirst) {
      this.jointFirst = { body, x: p.x, y: p.y };
      this.game.audio.pop();
      return;
    }
    const first = this.jointFirst;
    this.jointFirst = null;
    if (first.body === body) return;
    this.game.linkParts(tool.joint, first, { body, x: p.x, y: p.y });
  }

  onKey(e, down) {
    if (e.repeat) return;
    const key = e.key.toLowerCase();
    if (down && key === ' ') {
      e.preventDefault();
      this.game.togglePause();
      return;
    }
    if (down && key === 'x') { this.game.detonateAll(); return; }
    if (down && key === 'c') { this.game.clearLoose(); return; }
    if (key === 'f') { this.game.setRocketsLit(down); return; }
    if (!down) return;
    const tool = toolByKey(e.key);
    if (tool) this.game.setTool(tool.id);
  }
}

/** World point → a body's local frame, for joint anchors. */
export function worldPointToLocal(body, worldX, worldY) {
  const dx = worldX - body.x;
  const dy = worldY - body.y;
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

function toolByKey(key) {
  const wanted = key.length === 1 ? key.toUpperCase() : key;
  return TOOLS.find((t) => t.key === wanted) || null;
}
