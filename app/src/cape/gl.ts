import type { Mat, V3 } from './space';

export type GL = WebGL2RenderingContext;
export type MapSource = HTMLImageElement | { localUri: string } | {rgba: Uint8Array; width:number; height:number};
export interface Maps {
  limestone: MapSource;
  clouds: MapSource;
  pine: MapSource;
}

function handle<T>(h: T | null): T {
  if (!h) throw Error('图形资源不足，请关闭其他页面后重试');
  return h;
}

export class Program {
  private uniforms = new Map<string, WebGLUniformLocation | null>();
  // Uniform 值随程序保留。逐帧不变的画质参数和同一帧重复的开关不跨原生桥重复提交。
  private scalars = new Map<string, number>();
  private id: WebGLProgram;
  constructor(
    private gl: GL,
    vs: string,
    fs: string,
  ) {
    const program = handle(gl.createProgram());
    for (const [type, code] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const shader = handle(gl.createShader(type));
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const info = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        gl.deleteProgram(program);
        throw Error('着色器编译失败 ' + info);
      }
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw Error('图形程序连接失败 ' + info);
    }
    this.id = program;
  }
  release() {
    this.gl.deleteProgram(this.id);
  }
  use() {
    this.gl.useProgram(this.id);
  }
  private location(key: string) {
    if (!this.uniforms.has(key)) this.uniforms.set(key, this.gl.getUniformLocation(this.id, key));
    return this.uniforms.get(key);
  }
  matrix(key: string, m: Mat) {
    const u = this.location(key);
    if (u != null) this.gl.uniformMatrix4fv(u, false, m);
  }
  vec(key: string, v: V3) {
    const u = this.location(key);
    if (u != null) this.gl.uniform3f(u, ...v);
  }
  set(key: string, value: number) {
    const u = this.location(key);
    if (u != null && this.scalars.get(key) !== value) {
      this.gl.uniform1f(u, value);
      this.scalars.set(key, value);
    }
  }
  pair(key: string, x: number, y: number) {
    const u = this.location(key);
    if (u != null) this.gl.uniform2f(u, x, y);
  }
  four(key: string, x: number, y: number, z: number, w: number) {
    const u = this.location(key);
    if (u != null) this.gl.uniform4f(u, x, y, z, w);
  }
  samplers(units: Record<string, number>) {
    this.use();
    for (const [name, index] of Object.entries(units)) {
      const u = this.location(name);
      if (u != null) this.gl.uniform1i(u, index);
    }
  }
}

export interface BufferSet {
  id: WebGLBuffer;
  elements?: { count: number; type: number; id: WebGLBuffer };
  count: number;
  array: WebGLVertexArrayObject;
}
export interface Target {
  fb: WebGLFramebuffer;
  width: number;
  height: number;
  texture: WebGLTexture;
}

export class Device {
  private releaseItems: (() => void)[] = [];
  constructor(readonly gl: GL) {}
  // 随父设备释放，也可在转屏时单独回收尺寸相关的附件。
  temporary() {
    const pool = new Device(this.gl);
    this.releaseItems.push(() => pool.release());
    return pool;
  }
  program(vs: string, fs: string) {
    const result = new Program(this.gl, vs, fs);
    this.releaseItems.push(() => result.release());
    return result;
  }
  buffer(data: Float32Array, sizes: number[], stream = false): BufferSet {
    const gl = this.gl,
      id = handle(gl.createBuffer());
    this.releaseItems.push(() => gl.deleteBuffer(id));
    gl.bindBuffer(gl.ARRAY_BUFFER, id);
    gl.bufferData(gl.ARRAY_BUFFER, data, stream ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    const stride = sizes.reduce((sum, n) => sum + n, 0);
    // 同一块几何的布局在主画面、阴影和倒影中不变，避免每帧重复跨过 JS / GL 边界。
    const array = handle(gl.createVertexArray());
    this.releaseItems.push(() => gl.deleteVertexArray(array));
    gl.bindVertexArray(array);
    let offset = 0;
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, offset);
      offset += size * 4;
    });
    gl.bindVertexArray(null);
    return { id, count: data.length / stride, array };
  }
  byteAttribute(buffer: BufferSet, slot: number, data: Uint8Array) {
    const gl = this.gl, id = handle(gl.createBuffer());
    this.releaseItems.push(() => gl.deleteBuffer(id));
    gl.bindVertexArray(buffer.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, id);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, 1, gl.UNSIGNED_BYTE, false, 1, 0);
    gl.bindVertexArray(null);
  }
  indices(buffer: BufferSet, indices: Uint32Array | Uint16Array) {
    const gl = this.gl, elements = buffer.elements?.id ?? handle(gl.createBuffer());
    if (!buffer.elements) this.releaseItems.push(() => gl.deleteBuffer(elements));
    gl.bindVertexArray(buffer.array);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    buffer.elements = { id: elements, count: indices.length, type: indices.BYTES_PER_ELEMENT === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT };
    gl.bindVertexArray(null);
  }
  draw(buffer: BufferSet, mode: number = this.gl.TRIANGLES) {
    this.gl.bindVertexArray(buffer.array);
    if (buffer.elements) this.gl.drawElements(mode, buffer.elements.count, buffer.elements.type, 0);
    else this.gl.drawArrays(mode, 0, buffer.count);
  }
  useTex(unit: number, texture: WebGLTexture | null) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  }
  texture(source: MapSource | Uint8Array | null, width = 0, height = 0, repeat = true, sharp = false) {
    const gl = this.gl,
      k = gl.TEXTURE_2D;
    const tex = handle(gl.createTexture());
    this.releaseItems.push(() => gl.deleteTexture(tex));
    this.useTex(0, tex);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(k, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(k, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(k, gl.TEXTURE_MIN_FILTER, source ? gl.LINEAR_MIPMAP_LINEAR : sharp ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(k, gl.TEXTURE_MAG_FILTER, sharp ? gl.NEAREST : gl.LINEAR);
    if (source === null || source instanceof Uint8Array) {
      gl.texImage2D(k, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } else if ('rgba' in source) {
      gl.texImage2D(k,0,gl.RGBA,source.width,source.height,0,gl.RGBA,gl.UNSIGNED_BYTE,source.rgba);
    } else {
      // Expo GL 的六参数重载接受本地文件对象，Web 则传入已解码的图片。
      gl.texImage2D(k, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as HTMLImageElement);
    }
    if (source) gl.generateMipmap(k);
    return tex;
  }
  target(width: number, height: number, sharp = false, depthBits: 16 | 24 = 16): Target {
    const gl = this.gl;
    const texture = this.texture(null, width, height, false, sharp);
    const fb = handle(gl.createFramebuffer()),
      depth = handle(gl.createRenderbuffer());
    this.releaseItems.push(() => {
      gl.deleteRenderbuffer(depth);
      gl.deleteFramebuffer(fb);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, depthBits === 24 ? gl.DEPTH_COMPONENT24 : gl.DEPTH_COMPONENT16, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw Error('当前图形设备无法开启阴影和倒影');
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, texture, width, height };
  }
  targetView(target?: Target) {
    const g = this.gl;
    g.bindFramebuffer(g.FRAMEBUFFER, target?.fb ?? null);
    g.viewport(0, 0, target?.width || g.drawingBufferWidth, target?.height || g.drawingBufferHeight);
  }
  release() {
    this.gl.bindVertexArray?.(null);
    this.gl.useProgram(null);
    for (const fn of this.releaseItems.reverse()) fn();
    this.releaseItems = [];
  }
}
