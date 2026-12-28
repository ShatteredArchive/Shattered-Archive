// The demo redrawn (owner, 2026-12-27): medieval fantasy in the Might and Magic tradition, no oil painting, each
// township with its own look and people. Same 53 rooms as the third trial round, plus the 360 takes, the 2.5D rooms and the
// group picture. Writes output/mm/. Resumable.
//   bash apps/room-image-pipeline/trials/run.sh mm.mjs
import fs from 'node:fs';
import path from 'node:path';
import { OUT, clean, draw, loadAreas, upload } from './common.mjs';

const SAMPLE_ONLY = false;
const SAMPLES = ['az1003', 'az3505', 'az18575', 'az6418', 'az21528', 'az27335'];

const dir = path.join(OUT, 'mm');
const node = (class_type, inputs) => ({ class_type, inputs });

const STYLE =
  'Medieval high fantasy art in the classic Might and Magic tradition: a richly detailed digital fantasy illustration, ' +
  'clean crisp forms, vivid colour, dramatic light, adventurous and lived-in, seen at eye level by someone standing in the place. ' +
  'Nothing modern.';
// Said only in towns: elsewhere it made the model hang banners and signs in forests and caves.
const SIGNS = ' Any shop sign shows only a painted emblem, never words.';
const TOWNS = ['Althainia', 'New Thalos', 'Shalonesti', 'Thaxanos', 'Abaddon', 'Arkane', 'Verminasia', 'Marauders', 'Ganth', 'Nordmaar', 'Darkonin'];
// Inside a tower the outdoor look drew the tower itself into the room.
const INSIDE_LOOK = {
  'Dragon Tower': 'Dark stone, scaled dragon carvings, guttering braziers.',
  'Enchantress Tower': 'White marble, rose-violet enchantment, warm lamplight.',
};

// place: [look, people]. The look is materials and colour only, so the room's own description decides what is there.
const PLACES = {
  Althainia: ['A rich, virtuous human trading city: pale dressed stone, tall timbered guild houses, blue and gold banners, bright clear day.', 'merchants, shoppers, clerics in white, knights in blue surcoats and townsfolk'],
  'New Thalos': ['An Arabian desert sultanate: sandstone, domes, pointed arches, patterned tile, hot golden light.', 'traders, veiled travellers and palace guards in flowing robes and turbans'],
  Shalonesti: ['An elven kingdom of House Shalonost: white and green marble, leaf-shaped arches, living trees, soft green-gold light.', 'tall slender elves with pointed ears in green and silver'],
  Thaxanos: ['A dwarven city cut from a mountain: massive square pillars, angular runes, iron and bronze, warm forge light.', 'stout bearded dwarves in mail and leather'],
  Abaddon: ['An ancient undead city ruled by vampire queens: broken gothic stone, marsh, pale fog, cold moonlight, crimson.', 'pale vampire nobles, robed acolytes, skeletons and shambling undead'],
  Arkane: ['A mystical neutral kingdom of mages: weathered blue-grey stone, arcane sigils, glowing crystals, violet and teal dusk.', 'robed mages, apprentices, guards and travellers'],
  Verminasia: ['The capital of an evil kingdom: black basalt, iron spikes, chains, gargoyles, blood-red banners, sullen red light.', 'black-armoured soldiers, hooded townsfolk, dark priests and cutthroats'],
  Marauders: ['The stronghold of a conquering warband: rough grey stone, iron, hides, war standards, hard windy light.', 'scarred armed warriors in furs and mail'],
  Ganth: ['A minotaur kingdom: oversized monumental stone, horned carvings, bronze, red clay.', 'towering bull-headed minotaurs with horns, in bronze armour'],
  Nordmaar: ['A Celtic highland kingdom: green granite, thatched timber, knotwork, standing stones, grey mist.', 'highland clansfolk in tartan and wool cloaks'],
  Darkonin: ['A goblin and ogre kingdom in a split mountain peak: crude heavy stone, scrap iron, bone trophies, smoky fires, blowing snow.', 'small green goblins and huge hulking ogres'],
  'The Great Tree': ['Inside one colossal ancient tree where everything is larger than life: bark like cliffs, huge leaves, dappled light.', 'wood elf climbers and bright birds'],
  'Verdant Woods': ['A deep untouched green forest: thick canopy, ferns, mossy roots, shafts of light.', 'deer, woodland creatures and a hooded ranger'],
  'Enchantress Tower': ['A steaming jungle around a sorceress and her tower: deep greens, vines, humid haze, rose-violet enchantment.', 'jungle beasts and giant insects'],
  'Dragon Tower': ['A forbidding tower sacred to dragons in a thunderstorm: dark stone, scaled carvings, lightning, braziers.', 'scaled dragon men with spears'],
  'Ice Goblins': ['A savage goblin settlement in a frozen waste: blue ice, snow, crude shrines, runes, bitter blue light.', 'white-furred ice goblins with spears'],
  'Glonnoil Fjord': ['A frozen northern fjord: black rock, sheets of ice, heavy cold sea, pale low sun.', 'seals and sea birds'],
  'White Moon Isle': ['A warm goblin sea and island: bright sand, lush green, mist, a large pale moon.', 'goblin fishers in small boats and sea birds'],
  'The Rainforest': ['A primeval tropical rainforest: giant trunks, hanging vines, mist from wet ground, green gloom.', 'bright parrots, monkeys and a stalking panther'],
  'Crystal Bay': ['A tropical mountain bay: clear turquoise water, pale pebbles, steep rock, bright sun.', 'sea birds and bright fish'],
  'Magma Pits': ['Volcanic caves: ribbed black rock, rivers of molten lava, steam, fierce orange glow.', 'fire lizards and small imps'],
};

// What the description alone does not tell the model. Hand-marked for the trial; the pipeline needs its own way.
const INDOOR = ['az4176', 'az3578', 'az6418', 'az27335', 'az15925', 'az20062', 'az24010', 'az7146'];
const UNDERGROUND = ['az2689', 'az18671', 'az21843', 'az7160', 'az22744', 'az22748', 'az17124'];
const EMPTY = ['az22088', 'az17124', 'az1843'];

function setting(id, people, town) {
  if (id === 'az22088') return 'Trapped in total darkness under fallen rock and ice, a crushing space barely wider than the viewer, one thin crack of light.';
  const who = EMPTY.includes(id) ? '' : null;
  if (INDOOR.includes(id)) return `Indoors, inside one room with walls and a ceiling, no sky. A few ${people} are inside.`;
  if (UNDERGROUND.includes(id)) return `Underground, rock or masonry overhead, no sky. ${who ?? `A few ${people} are here.`}`;
  return who ?? (town ? `The place is alive with people and creatures: ${people}, near and far.` : `Here and there: ${people}.`);
}

// Lettering is wanted only when spelled right (owner, 2026-12-27). A name quoted on its own is spelled far more
// reliably than one left inside the description. An empty list means no writing at all.
const SIGN_TEXT = {
  az1003: ['Nexus Map Shop', 'Althainian Apothecary'],
  az996: ["Clerics' Guild", 'Grunting Boar Inn'],
  az1007: ['General Store', "Jeweller's Shop"],
  az11143: ['Inn'],
  az1219: [],
  az1006: [],
};
const signs = (id, town) => {
  const text = SIGN_TEXT[id];
  if (!text) return town ? SIGNS : '';
  if (text.length === 0) return ' There is no writing anywhere, only painted emblems.';
  return ` The only writing is on ${text.length} large clear sign${text.length > 1 ? 's' : ''}: ${text.map((t) => `"${t}"`).join(' and ')}, spelled exactly so. Everything else carries painted emblems, no writing.`;
};
const lane = (s) => clean(s).replace(/\bstreet\b/gi, 'lane').replace(/\bavenue\b/gi, 'way');
const words = (place, id, title, description) => {
  const [outside, people] = PLACES[place];
  const town = TOWNS.includes(place);
  const look = (INDOOR.includes(id) || UNDERGROUND.includes(id)) && INSIDE_LOOK[place] ? INSIDE_LOOK[place] : outside;
  return `${STYLE}${signs(id, town)} ${look} ${setting(id, people, town)} ${lane(description)} This is ${lane(title).toLowerCase()}.`;
};

function graph(prompt, seed, { width = 1344, height = 768, refs = [], megapixels = 1 } = {}) {
  const g = {
    1: node('UNETLoader', { unet_name: 'flux3-image-klein-int8-convrot.safetensors', weight_dtype: 'default' }),
    2: node('CLIPLoader', { clip_name: 'qwen3vl_4b_int8_convrot.safetensors', type: 'flux3' }),
    3: node('VAELoader', { vae_name: 'flux2-vae.safetensors' }),
    4: node('CLIPTextEncode', { text: prompt, clip: ['2', 0] }),
    5: node('ConditioningZeroOut', { conditioning: ['4', 0] }),
    6: node('EmptyFlux2LatentImage', { width, height, batch_size: 1 }),
    7: node('KSampler', { seed, steps: 16, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1, model: ['1', 0], positive: ['4', 0], negative: ['5', 0], latent_image: ['6', 0] }),
    8: node('VAEDecode', { samples: ['7', 0], vae: ['3', 0] }),
    9: node('SaveImage', { images: ['8', 0], filename_prefix: 'trial' }),
  };
  if (refs.length > 0) {
    const inputs = { positive: ['4', 0], negative: ['5', 0], vae: ['3', 0], resolution: 'resize', 'resolution.megapixels': megapixels };
    refs.forEach((name, i) => {
      g[100 + i] = node('LoadImage', { image: name });
      inputs[`images.image${i}`] = [`${100 + i}`, 0];
    });
    g[20] = node('ReferenceMultiLatent', inputs);
    Object.assign(g[7].inputs, { positive: ['20', 0], negative: ['20', 1] });
  }
  return g;
}

let drawn = 0;
async function picture(name, make) {
  const file = path.join(dir, `${name}.png`);
  if (fs.existsSync(file)) return;
  try {
    const seconds = await draw(await make(), `${file}.part`);
    fs.renameSync(`${file}.part`, file);
    drawn += 1;
    console.log(name, seconds, 's');
  } catch (err) {
    console.log('FAILED', name, err.message);
    process.exitCode = 1;
  }
}

// Seeds moved on after a take came out with a garbled sign.
const ROOM_RETAKE = { az996: 200 };
const VIEW_RETAKE = { az1003: 100, az1007: 100 };

fs.mkdirSync(path.join(dir, 'rooms'), { recursive: true });
const all = JSON.parse(fs.readFileSync(path.join(OUT, 'round3', 'rooms.json'), 'utf8'));
for (const [i, room] of all.entries()) {
  if (SAMPLE_ONLY && !SAMPLES.includes(room.id)) continue;
  await picture(`rooms/${room.id}`, () => graph(words(room.place, room.id, room.title, room.description), 1000 + i + (ROOM_RETAKE[room.id] ?? 0)));
}

if (!SAMPLE_ONLY) {
  const { rooms } = loadAreas(['Althainia']);
  const scene = (id) => words('Althainia', id, rooms.get(id).title, rooms.get(id).description);
  for (const n of [1, 2]) {
    await picture(`pano-${n}`, () =>
      graph(`360 degree equirectangular panorama, a full turn seen from one spot, level horizon, the left edge continues the right edge. ${scene('az1003')}`, n, { width: 2048, height: 1024 }),
    );
  }

  const views = JSON.parse(fs.readFileSync(path.join(OUT, 'trial34', 'manifest.json'), 'utf8')).map((r) => r.id);
  for (const id of views) await picture(`view-${id}`, () => graph(scene(id), (id === 'az1003' ? 3001 : 4000 + Number(id.slice(2))) + (VIEW_RETAKE[id] ?? 0)));
  for (const id of views) {
    await picture(`depth-${id}`, async () => ({
      1: node('LoadImage', { image: await upload(path.join(dir, `view-${id}.png`), `mm-view-${id}.png`) }),
      2: node('LoadMoGeModel', { model_name: 'moge_2_vitl_normal_fp16.safetensors' }),
      3: node('MoGeInference', { moge_model: ['2', 0], image: ['1', 0], resolution_level: 9, fov_x_degrees: 0, batch_size: 1, force_projection: true, apply_mask: false, refine_steps: 3 }),
      4: node('MoGeRender', { moge_geometry: ['3', 0], output: 'depth' }),
      5: node('SaveImage', { images: ['4', 0], filename_prefix: 'trial' }),
    }));
  }

  const PEOPLE = [
    ['melchaleve', 'a tall long-haired knight in dark plate armour with a glowing violet sigil on the breastplate, holding a spear'],
    ['symantha', 'a regal woman with long curled brown hair, a circlet and a deep violet velvet gown'],
    ['telthian', 'a dark-haired man in black and crimson lordly clothes, a ball of fire in his hand'],
    ['ithelim', 'a silver-haired bearded gentleman in a cream fur-collared coat over a green waistcoat'],
    ['daizi', 'a man with long straight black hair in white robes with a purple sash, carrying a staff'],
    ['ostrim', 'a bearded tattooed warrior in furs and steel with a great axe on his shoulder'],
    ['zayk', 'a long black haired knight in black armour with a ragged purple cloak and a longsword'],
    ['aothien', 'a small blue dragon with grey horns and spread wings'],
  ];
  const group =
    'A group portrait of exactly eight members of a secretive order, standing together in a dark gothic hall with tall arches, ' +
    'violet banners and candlelight. Medieval high fantasy art in the classic Might and Magic tradition, a richly detailed digital fantasy illustration. ' +
    'Everyone is shown full length, side by side, each clearly apart. ' +
    PEOPLE.map(([, look], i) => `Figure ${i + 1} is the one from <ref_image_${i}>: ${look}.`).join(' ') +
    ' Keep the face, hair and clothing of each reference picture. The small blue dragon sits at the front.';
  await picture('group-22', async () => {
    const refs = [];
    for (const [name] of PEOPLE) refs.push(await upload(path.join(OUT, 'group', 'refs', `${name}.png`), `group-${name}.png`));
    return graph(group, 22, { width: 1792, height: 1024, refs, megapixels: 0.5 });
  });
}
console.log('done;', drawn, 'drawn this run');
