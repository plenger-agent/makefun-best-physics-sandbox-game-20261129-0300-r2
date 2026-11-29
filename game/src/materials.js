// The material table: what every buildable part is made of.
//
// A material decides how a body behaves — density sets its weight,
// friction and restitution set how it grips and bounces — and how the
// renderer paints it: base colours plus the texture style drawn over the
// shape. Parts read well in a screenshot because each one looks like
// what it is: pale pine, dark oak, riveted steel, brittle glass, springy
// rubber, rough stone, slick ice, heavy gold and balloon skin that falls
// up instead of down.

export const MATERIALS = {
  pine: {
    label: 'Pine',
    density: 0.55,
    friction: 0.55,
    restitution: 0.08,
    fill: '#d9a45f',
    edge: '#a97735',
    grain: '#bd873f',
    style: 'wood',
  },
  oak: {
    label: 'Oak',
    density: 0.95,
    friction: 0.7,
    restitution: 0.05,
    fill: '#9c6b3d',
    edge: '#6f4823',
    grain: '#7d5527',
    style: 'wood',
  },
  steel: {
    label: 'Steel',
    density: 2.4,
    friction: 0.35,
    restitution: 0.18,
    fill: '#9fb2c1',
    edge: '#63798c',
    grain: '#7e97ab',
    style: 'metal',
  },
  glass: {
    label: 'Glass',
    density: 0.8,
    friction: 0.12,
    restitution: 0.22,
    fill: 'rgba(168, 216, 234, 0.55)',
    edge: '#7fb6cc',
    grain: 'rgba(255, 255, 255, 0.65)',
    style: 'glass',
    // Closing speed (px/s) past which a glass body shatters on impact.
    breakSpeed: 330,
  },
  rubber: {
    label: 'Rubber',
    density: 0.7,
    friction: 0.95,
    restitution: 0.78,
    fill: '#4c4f57',
    edge: '#2e3036',
    grain: '#62666f',
    style: 'rubber',
  },
  stone: {
    label: 'Stone',
    density: 1.9,
    friction: 0.85,
    restitution: 0.04,
    fill: '#a49a8c',
    edge: '#776d5f',
    grain: '#8a8072',
    style: 'stone',
  },
  ice: {
    label: 'Ice',
    density: 0.85,
    friction: 0.03,
    restitution: 0.3,
    fill: '#cfe9f7',
    edge: '#93c2dd',
    grain: '#eaf7ff',
    style: 'ice',
  },
  gold: {
    label: 'Idol gold',
    density: 2.2,
    friction: 0.4,
    restitution: 0.25,
    fill: '#f5b921',
    edge: '#c78d0e',
    grain: '#ffd34d',
    style: 'metal',
  },
  balloon: {
    label: 'Balloon',
    density: 0.12,
    friction: 0.5,
    restitution: 0.55,
    fill: '#e4572e',
    edge: '#b23a1a',
    grain: '#ff8a5c',
    style: 'balloon',
    // Balloons pull against gravity: a negative gravity scale.
    gravityScale: -0.85,
  },
};

/** Look a material up by key; unknown keys come back as pine. */
export function materialOf(key) {
  return MATERIALS[key] || MATERIALS.pine;
}
