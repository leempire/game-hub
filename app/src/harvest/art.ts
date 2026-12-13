import { norm, pose } from '../cape/space';
import { Material as M, Sculpt, skeleton, tint } from '../ridge/sculpt';
import type { Actor, LandscapeArt } from '../ridge/scene';
import { machine, truckPose } from './machine';
import type { FarmFrame } from './types';
import type { Farmland } from './farm';
import { railway } from './railway';
import { wheel } from './wheel';
import { wheat } from './wheat';

const wood = 0x824d28,
  white = 0xf3e8ce,
  brick = 0xb14324,
  iron = 0x373e45,
  trim = 0xf9e9c9;
const pair = [-1, 1];

function mill(on: boolean) {
  const m = new Sculpt();
  m.shape(
    [
      [-2.5, 3.45, 3.45],
      [0.7, 3.45, 3.45],
      [1, 3.19, 3.19],
      [6, 2.56, 2.56],
      [6.27, 2.86, 2.86],
      [6.48, 2.86, 2.86],
      [6.6, 2.43, 2.43],
      [11.5, 2.04, 2.04],
      [11.7, 2.12, 2.12],
      [12, 2.16, 2.16],
    ],
    (i) => (i < 2 || i === 3 || i === 4 || i >= 7 ? wood : white),
    M.Matte,
    20,
  );
  m.shape(
    [
      [11.99, 2.55, 2.55],
      [12.37, 2.55, 2.55],
      [13.62, 1.68, 1.68],
      [14.8, 0.25, 0.25],
      [14.91, 0.01, 0.01],
    ],
    (i, j) => (i === 0 ? iron : tint(brick, 1 + 0.084 * (j % 3))),
    M.Shell,
    16,
  );
  m.rod([0, 14.79, 0], [0, 16.47, 0], 0.084, 0.061, iron);
  m.triangle([0, 16.42, 0], [0, 15.79, 0], [1.81, 16.15, 0.3], on ? 0xffce63 : brick, M.Canvas);
  for (let i = 0; i < 8; i++)
    m.at([0, 0, 0], Math.PI * i * 0.25, () => {
      if (i % 2 === 0) {
        m.box([0, 1.541, 3.09], [1.62, 3.14, 0.36], wood, M.Timber);
        m.box([0, 1.33, 3.27], [1.25, 2.8, 0.079], 0x452e26, M.Timber);
        for (const h of [0.48, 2.28]) m.box([0, h, 3.32], [1.338, 0.1, 0.088], iron, M.Alloy);
      } else {
        for (const [y, z] of [
          [4, 2.85],
          [8, 2.29],
        ]) {
          m.box([0, y, z], [0.899, 1.46, 0.26], iron, M.Timber);
          m.box([0, y, z + 0.146], [0.758, 1.266, 0.134], on ? 0xffc665 : 0x455968, on ? M.Glow : M.Window);
          m.box([0, y, z + 0.225], [0.084, 1.38, 0.049], trim);
          m.box([0, y, z + 0.224], [0.749, 0.076, 0.055], trim);
        }
      }
    });
  for (let i = 0; i < 16; i++)
    m.at([0, 0, 0], (Math.PI * i) / 8, () => {
      m.rod([0, 5.12, 2.59], [0, 6.3, 3.63], 0.101, 0.083, wood, M.Timber, 5);
      m.box([0, 6.382, 3.07], [1.445, 0.18, 1.16], wood, M.Timber);
      m.box([0, 6.966, 3.617], [0.09, 1.197, 0.096], wood, M.Timber);
      for (const y of [7.008, 7.55]) m.box([0, y, 3.617], [1.455, 0.092, 0.108], wood, M.Timber);
    });
  m.rod([0, 10.92, 1.64], [0, 10.92, 4.44], 0.395, 0.34, iron, M.Alloy, 12);
  // 外挑木架、滑轮和缝口麻袋，与风车共用网格和材质。
  m.box([3.04, 8.45, 0], [0.23, 4.2, 0.23], wood, M.Timber);
  m.box([3.79, 10.27, 0], [2.03, 0.23, 0.29], wood, M.Timber);
  m.rod([3.05, 8.91, 0], [4.32, 10.23, 0], 0.11, 0.12, wood, M.Timber, 6);
  m.rod([4.39, 10.12, -0.23], [4.39, 10.12, 0.23], 0.28, 0.28, iron, M.Alloy, 9);
  m.bone = 2;
  m.shape(
    [
      [0, 0.31, 0.35],
      [0.13, 0.52, 0.49],
      [0.62, 0.52, 0.48],
      [1, 0.29, 0.35],
      [1.1, 0.143, 0.154],
      [1.23, 0.25, 0.189],
    ],
    (i, j) => tint(0xe6c791, 1 + (j % 2) * 0.049),
    M.Canvas,
    9,
  );
  m.shape(
    [
      [0.39, 0.54, 0.5],
      [0.56, 0.54, 0.5],
    ],
    brick,
    M.Canvas,
    9,
  );
  m.shape(
    [
      [1.09, 0.191, 0.192],
      [1.15, 0.192, 0.192],
    ],
    iron,
    M.Matte,
    8,
  );
  m.bone = 3;
  m.rod([0, 0, 0], [0, -1, 0], 0.011, 0.011, wood, M.Matte, 4);
  m.bone = 1;
  for (let i = 0; i < 4; i++)
    m.at(
      [0, 0, 0],
      0,
      () => {
        m.box([0, 4.43, 0], [0.295, 8.92, 0.25], wood, M.Timber);
        m.box([0.68, 5.39, 0], [1.34, 6.85, 0.117], on ? 0xffda87 : trim, M.Canvas);
        m.box([1.33, 5.43, 0], [0.14, 6.96, 0.185], wood, M.Timber);
        for (let j = 0; j < 9; j++) m.box([0.65, 2 + j * 0.852, 0.01], [1.57, 0.086, 0.186], wood, M.Timber);
        m.box([0.669, 8.354, 0.101], [1.359, 0.695, 0.075], on ? 0xef5f16 : brick, M.Shell);
      },
      0,
      0.42 + i * Math.PI * 0.5,
    );
  m.ellipsoid([0, 0, 0.284], [0.52, 0.52, 0.35], on ? 0xffd871 : brick, on ? M.Glow : M.Shell);
  return m;
}

function barn(w: number, d: number, h: number) {
  const m = new Sculpt(false);
  if (w === d) {
    m.shape(
      [
        [-1.5, w, d],
        [h * 0.86, w, d],
        [h * 0.9, w * 1.04, d * 1.04],
        [h, 0.19, 0.19],
        [h, 0.01, 0.01],
      ],
      (i) => (i === 0 ? 0xa0acaa : brick),
      M.Alloy,
      24,
    );
    for (let i = 0; i < 8; i++)
      m.shape(
        [
          [h * 0.11 * i, w + 0.05, d + 0.05],
          [h * 0.11 * i + 0.12, w + 0.05, d + 0.05],
        ],
        iron,
        M.Alloy,
        20,
      );
    return m;
  }
  const height = h * 0.67;
  m.box([0, (height - 2) / 2, 0], [w * 2, height + 2, d * 2], brick, M.Timber);
  for (const a of pair) {
    for (let i = -w; i < w; i += 0.61)
      m.box([i, height * 0.42, a * d], [0.068, height * 1.16, 0.17], 0x7f2f1c, M.Timber);
    m.triangle([-w, height, a * d], [0, h, a * d], [w, height, a * d], 0xbf5633, M.Timber);
    m.box([0, height * 0.449, a * (d + 0.18)], [w * 0.74, height * 0.936, 0.119], 0x813328, M.Timber);
    m.box([0, height * 0.94, a * (d + 0.23)], [w * 0.782, 0.18, 0.19], trim);
    m.box([0, height + 0.76, a * d], [1.215, 1.117, 0.178], iron, M.Window);
    for (const side of pair) {
      m.box([side * w * 0.369, height * 0.393, a * (d + 0.252)], [0.223, height * 1.14, 0.138], trim);
      m.rod(
        [side * w * 0.364, 0.1, a * (d + 0.251)],
        [-side * w * 0.364, height * 0.94, a * (d + 0.251)],
        0.108,
        0.108,
        trim,
        M.Matte,
        6,
      );
      m.box([side * w, height * 0.4, a * d], [0.16, height * 1.236, 0.233], white);
      m.rod([side * w, height, a * d], [0, h, a * d], 0.117, 0.117, trim);
    }
    const angle = -a * Math.atan((h - height) / w);
    m.at(
      [a * w * 0.5, (h + height) * 0.5, 0],
      0,
      () => {
        m.box([0, 0.125, 0], [Math.hypot(w, h - height) + 0.63, 0.22, 2 * d + 0.81], 0x485761, M.Alloy);
        for (let i = -d - 0.2; i < d + 0.2; i += 0.621)
          m.box([0, 0.24, i], [w + 0.901, 0.06, 0.07], iron, M.Alloy);
      },
      0,
      angle,
    );
  }
  m.box([0, h + 0.25, 0], [0.233, 0.191, d * 2 + 1.002], iron, M.Alloy);
  return m;
}

// 铜质风仪的圆环、刻度与珐琅指针。随目标一起显现，镜面与远景无需重复绘制。
function compass() {
  const m = new Sculpt(false);
  const brass = 0xf7b045;
  m.rod([0, 0, 0], [0, 2.31, 0], 0.062, 0.044, brass, M.Alloy, 8);
  m.ellipsoid([0, 2.28, 0], [0.18, 0.16, 0.18], brass, M.Alloy);
  m.at([0, 3.14, 0], 0, () => {
    const turn = (Math.PI * 2) / 24;
    for (let i = 0; i < 24; i++) {
      const u = i * turn,
        v = u + turn;
      m.rod(
        [Math.sin(u) * 0.82, Math.cos(u) * 0.82, 0],
        [Math.sin(v) * 0.82, Math.cos(v) * 0.82, 0],
        0.064,
        0.064,
        brass,
        M.Alloy,
        6,
      );
      if (i % 3 === 0)
        m.rod(
          [Math.sin(u) * 0.62, Math.cos(u) * 0.62, 0],
          [Math.sin(u) * 0.82, Math.cos(u) * 0.82, 0],
          0.019,
          0.04,
          0xffec8c,
          M.Glow,
          5,
        );
    }
    for (const a of pair) {
      m.rod(
        [0, 0, 0],
        [0.32 * a, 0.6 * a, 0],
        0.163,
        0.01,
        a === 1 ? 0xf55422 : 0xfff1ae,
        a === 1 ? M.Shell : M.Glow,
        4,
      );
    }
    m.ellipsoid([0, 0, 0], [0.129, 0.129, 0.175], brass, M.Alloy);
  });
  return m;
}

export function landscape(v: Farmland): LandscapeArt {
  return {
    plateau: !!v.data.rail,
    autumn: !!v.data.rail,
    label: v.data.rail ? '风穗原野赤岩高原' : v.data.flow ? '风穗原野云溪梯田' : '风穗原野三维农场',
    textures: {
      grain: v.data.rail
        ? require('../../assets/harvest/sorghum.png')
        : v.data.flow
          ? require('../../assets/harvest/rice.png')
          : require('../../assets/harvest/wheat.png'),
    },
    meadow: (x, z) => v.locate(x, z, 0.4) < 0,
    sun: v.data.rail
      ? norm([-0.732, 0.43, 0.52])
      : v.data.flow
        ? norm([-0.88, 0.479, -0.371])
        : norm([0.58, 0.58, -0.62]),
    field: wheat,
    cast(device) {
      const cars = v.data.colors.map((c) => Number.parseInt(c.slice(1), 16));
      const models = new Map<number, ReturnType<Sculpt['upload']>>();
      const needle = v.data.relics ? compass().upload(device) : null;
      const towers = [mill(false).upload(device), mill(true).upload(device)];
      const freight = v.data.rail ? railway(device, v, v.data.rail) : null;
      const wheels = v.data.flow ? [wheel(false).upload(device), wheel(true).upload(device)] : null;
      const dams = v.data.flow?.wheels.map(({ x, z }) => {
        const y = v.ground(x, z);
        return { x, y, z, root: pose([x, y, z], -0.31) };
      });
      const farms = v.data.barns.map(([x, z, w, d, h]) => {
        const y = v.ground(x, z);
        return {
          x,
          y: y + h * 0.5,
          z,
          radius: w + d + h,
          shape: barn(w, d, h).upload(device),
          pose: pose([x, y, z]),
        };
      });
      const bases = v.data.places.map(({ x, z, yaw }) => {
        const y = v.ground(x, z);
        return { x, y, z, root: pose([x, y, z], yaw) };
      });
      return (frame, eye, hide) => {
        const f = frame as FarmFrame;
        const list: Actor[] = [...farms];
        if (freight) freight(list, f, eye);
        if (needle && f.relics) {
          for (const { x, z } of f.relics.pieces) {
            if (x == null || z == null || (eye[0] - x) ** 2 + (eye[2] - z) ** 2 > 72 * 72) continue;
            const y = v.ground(x, z),
              yaw = Math.atan2(eye[0] - x, eye[2] - z) + 0.32 * Math.sin(f.clock * 2);
            list.push({
              x,
              y: y + 2,
              z,
              shape: needle,
              radius: 2.2,
              pose: pose([x, y, z], yaw),
              reflect: false,
            });
          }
        }
        if (wheels && dams && f.flow)
          for (let i = 0; i < dams.length; i++) {
            const { x, y, z, root } = dams[i];
            const flowing = f.flow.progress[i] >= f.flow.goal;
            const rig = skeleton();
            rig.bones.set(root);
            rig.put(1, root, [0, 3.62, 0], 0, flowing ? f.clock * 0.62 : 0);
            list.push({
              x,
              y: y + 3.62,
              z,
              radius: 5.7,
              shape: wheels[Number(flowing)],
              pose: rig.bones,
              reflect: false,
            });
          }
        for (let i = 0; i < bases.length; i++) {
          const { x, y, z, root } = bases[i];
          const rig = skeleton();
          rig.bones.set(root);
          rig.put(1, root, [0, 10.92, 4.193], 0, 0, f.millAngle[i]);
          const deadline = f.millhouse?.until[i] ?? 0;
          const left = deadline - f.trip.tick;
          const k = left / ((v.data.kitchen?.seconds ?? 1) * v.rules.rate);
          const h = left > 0 ? 1.1 + 3.1 * (1 - Math.cos(Math.PI * 2 * k)) : 1.1;
          rig.put(2, root, [4.39, h, 0], 0, 0, left > 0 ? Math.sin(f.clock * 2.7) * 0.06 : 0);
          rig.put(3, root, [4.39, 10.12, 0], 0, 0, 0, Math.max(0.03, 9.01 - h));
          list.push({ x, y: y + 10, z, radius: 13, shape: towers[Number(i < f.mills)], pose: rig.bones });
        }
        for (const p of f.trucks) {
          const me = p.driver.id === f.uid;
          if (p.driver.departed || (me && hide)) continue;
          const detail = me || Math.hypot(p.x - eye[0], p.z - eye[2]) < 35;
          const key = p.driver.seat * 2 + Number(detail);
          let mesh = models.get(key);
          if (!mesh) {
            mesh = machine(cars[p.driver.seat], detail).upload(device);
            models.set(key, mesh);
          }
          list.push({
            x: p.x,
            y: v.ground(p.x, p.z) + 1.37,
            z: p.z,
            radius: 3 + p.driver.width * 0.5,
            shape: mesh,
            pose: truckPose(v, p, f.clock),
            reflect: !me,
          });
        }
        return list;
      };
    },
  };
}
