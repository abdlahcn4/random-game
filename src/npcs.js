// ============================================================
// npcs.js — friendly NPCs: idle life, facing, interaction hooks.
// ============================================================
import * as THREE from 'three';
import { Rig, makeWeapon } from './rig.js';
import { NPC_DEFS } from './data/quests.js';
import { clamp, dampAngle, rand, chance } from './util.js';

const NPC_RIGS = {
  elder: { build: 'human', skin: 0xb08a68, hairColor: 0xd8d4cc, hairStyle: 'topknot', armor: 0x4a4038, trim: 0x8a7a5a, cloth: 0x5a5044, scale: .92, face: 'none', kimonoSleeves: true },
  genzo: { build: 'human', skin: 0x8a6242, hair: false, armor: 0x3a2a1a, trim: 0x6a4a2a, cloth: 0x2e241a, scale: 1.1, face: 'none', kimonoSleeves: false },
  akemi: { build: 'human', skin: 0xd8a878, hairColor: 0x241a14, hairStyle: 'long', armor: 0x8a3050, trim: 0xe8c86a, cloth: 0xa84a68, scale: .95, face: 'none', kimonoSleeves: true },
  kitsune_spirit: { build: 'spirit', robe: 0xe8622a, trim: 0xffb347, skin: 0xf5e6d0, glow: 0xff8844, foxEars: true, longHair: true },
  hunter_chief: { build: 'human', skin: 0xa87850, hairColor: 0x3a2a1a, hairStyle: 'topknot', armor: 0x4a4238, trim: 0x7a6242, cloakColor: 0x6a5236, scale: 1.08, face: 'scar' },
  gravedigger: { build: 'human', skin: 0x9a7a5c, hairColor: 0xc8c4bc, hairStyle: 'topknot', armor: 0x3a3a34, trim: 0x5a5a50, scale: .95, face: 'none' },
  child: { build: 'human', skin: 0xd8a878, hairColor: 0x1a1410, hairStyle: 'ponytail', armor: 0x4a6a8a, trim: 0x8ab0d0, scale: .68, face: 'none', kimonoSleeves: true },
  monk: { build: 'human', skin: 0x9a7252, hair: false, armor: 0x5a5040, trim: 0x8a7a5a, cloth: 0x6a5e48, scale: 1.02, face: 'none', kimonoSleeves: true },
  guard: { build: 'human', skin: 0xb08a68, hairColor: 0x241a12, hairStyle: 'topknot', armor: 0x33405a, trim: 0x8a9ab0, helmet: 'kasa', kasaColor: 0x4a4a52, scale: 1.02, face: 'none' },
  hunter: { build: 'human', skin: 0xa87850, hairColor: 0x2a1e14, hairStyle: 'topknot', armor: 0x5a4a32, trim: 0x8a7248, scale: .95, face: 'scar' },
};

export class NPC {
  constructor(game, id, x, z, yaw = 0) {
    this.game = game;
    this.id = id;
    this.def = NPC_DEFS[id] || { name: id, jp: '', portrait: '人' };
    this.pos = new THREE.Vector3(x, game.world.groundAt(x, z), z);
    this.baseYaw = yaw;
    this.yaw = yaw;
    this.radius = .45;
    const rigOpts = NPC_RIGS[id] || NPC_RIGS.guard;
    this.rig = new Rig(rigOpts.build, rigOpts);
    if (id === 'guard') this.rig.setWeapon(makeWeapon('spear', {}), 'R');
    game.scene.add(this.rig.root);
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = yaw;
    this.bowT = rand(4, 12);
    this.trapped = id === 'hunter' && !game.quests.flags.hunterFreed;
    this.mochi = null;
    if (id === 'cat') this._buildCat();
  }
  _buildCat() {
    // tiny cat: sphere body, head, ears, tail
    const g = new THREE.Group();
    const fur = new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: .9, flatShading: true });
    const body = new THREE.Mesh(new THREE.SphereGeometry(.18, 7, 6), fur); body.scale.set(1.3, .9, 1); body.position.y = .16;
    const head = new THREE.Mesh(new THREE.SphereGeometry(.12, 7, 6), fur); head.position.set(0, .26, .2);
    const earL = new THREE.Mesh(new THREE.ConeGeometry(.04, .08, 4), fur); earL.position.set(-.05, .36, .18);
    const earR = earL.clone(); earR.position.x = .05;
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(.02, .035, .3, 5), fur); tail.position.set(0, .24, -.2); tail.rotation.x = -.8;
    g.add(body, head, earL, earR, tail);
    this.rig.root.add(g);
    this.catMesh = g;
  }
  get center() { return new THREE.Vector3(this.pos.x, this.pos.y + 1, this.pos.z); }
  get alive() { return true; }

  update(dt, game) {
    const p = game.player;
    const d = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
    // face player when close
    if (d < 7 && p.alive) {
      const ty = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
      this.yaw = dampAngle(this.yaw, ty, 3, dt);
    } else if (d >= 7) {
      this.yaw = dampAngle(this.yaw, this.baseYaw, 1, dt);
    }
    // occasional bow / gesture
    this.bowT -= dt;
    if (this.bowT <= 0 && !this.rig.isAnimating()) {
      this.bowT = rand(8, 20);
      if (chance(.4)) this.rig.play('bow', 2);
    }
    this.rig.move.speed = 0;
    if (this.id === 'kitsune_spirit') {
      this.rig.root.position.y = this.pos.y + .3 + Math.sin(game.time * 1.6) * .12;
    }
    if (this.catMesh) {
      this.catMesh.rotation.y = Math.sin(game.time * 2) * .3;
      if (chance(dt * .3)) game.audio.playAt('cat', this.pos, { vol: .6 });
    }
    this.rig.root.rotation.y = this.yaw;
    this.rig.update(dt, game.time);
  }
}