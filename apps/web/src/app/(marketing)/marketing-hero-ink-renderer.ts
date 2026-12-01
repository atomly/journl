type Grain = readonly [x: number, y: number, noise: number, size: number];

const vertexSource = `
attribute vec4 grain;
uniform vec2 extent;
uniform vec2 fieldSize;
uniform float cellSize;
uniform float pixelRatio;
uniform sampler2D field;
uniform float time;
uniform vec3 violet;
uniform vec3 blue;
uniform vec3 mint;
varying mediump vec4 ink;

void main() {
  vec2 grid = clamp(grain.xy / cellSize + 1.0, vec2(0.5), fieldSize - 1.5);
  vec3 dye = texture2D(field, (grid + 0.5) / fieldSize).rgb * 4.0;
  float density = dye.r + dye.g;
  if (density < 0.065 + grain.z * 0.72) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    gl_PointSize = 1.0;
    ink = vec4(0.0);
    return;
  }
  vec2 position = grain.xy / extent;
  gl_Position = vec4(position * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  gl_PointSize = max(1.0, grain.w * pixelRatio);
  float mixValue = dye.g / density;
  float hue = 0.5 - 0.5 * cos(3.14159 * (mixValue + time * 0.52));
  vec3 color = mix(mix(violet, blue, min(1.0, hue * 2.0)), mint, max(0.0, hue * 2.0 - 1.0));
  float alpha = min(0.94, density * 0.45 + dye.b * 0.23) * (0.42 + grain.z * 0.58);
  ink = vec4(color * alpha, alpha);
}
`;

const fragmentSource = `
precision mediump float;
varying mediump vec4 ink;
void main() {
  gl_FragColor = ink;
}
`;

const dark: [number[], number[], number[]] = [
  [0.65, 0.47, 1],
  [0.33, 0.68, 1],
  [0.36, 1, 0.71],
];
const light: [number[], number[], number[]] = [
  [0.38, 0.19, 0.75],
  [0.09, 0.42, 0.72],
  [0.01, 0.55, 0.34],
];

export function createInkRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", {
    antialias: false,
    depth: false,
    powerPreference: "low-power",
    stencil: false,
  });
  if (!gl || gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 1)
    return null;

  function compile(type: number, source: string) {
    const shader = gl?.createShader(type);
    if (!gl || !shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  }

  const vertex = compile(gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (program && vertex && fragment) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
  }
  if (vertex) gl.deleteShader(vertex);
  if (fragment) gl.deleteShader(fragment);
  if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (program) gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  if (!buffer || !texture) {
    gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
    return null;
  }

  // biome-ignore lint/correctness/useHookAtTopLevel: WebGL program binding.
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const attribute = gl.getAttribLocation(program, "grain");
  gl.enableVertexAttribArray(attribute);
  gl.vertexAttribPointer(attribute, 4, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const extent = gl.getUniformLocation(program, "extent");
  const fieldSize = gl.getUniformLocation(program, "fieldSize");
  const cellSize = gl.getUniformLocation(program, "cellSize");
  const pixelRatio = gl.getUniformLocation(program, "pixelRatio");
  const time = gl.getUniformLocation(program, "time");
  const violet = gl.getUniformLocation(program, "violet");
  const blue = gl.getUniformLocation(program, "blue");
  const mint = gl.getUniformLocation(program, "mint");
  let pixels: Uint8Array;
  let columns = 0;
  let rows = 0;
  let count = 0;

  return {
    clear() {
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
    draw(
      a: Float32Array,
      b: Float32Array,
      seconds: number,
      darkTheme: boolean,
    ) {
      for (let i = 0; i < a.length; i++) {
        const left = a[i] ?? 0;
        const right = b[i] ?? 0;
        const edge =
          Math.abs((a[i + 1] ?? 0) - (a[i - 1] ?? 0)) +
          Math.abs((b[i + columns] ?? 0) - (b[i - columns] ?? 0));
        pixels[i * 4] = Math.min(255, left * 63.75);
        pixels[i * 4 + 1] = Math.min(255, right * 63.75);
        pixels[i * 4 + 2] = Math.min(255, edge * 63.75);
      }
      const palette = darkTheme ? dark : light;
      gl.uniform3fv(violet, palette[0]);
      gl.uniform3fv(blue, palette[1]);
      gl.uniform3fv(mint, palette[2]);
      gl.uniform1f(time, seconds % (2 / 0.52));
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        columns,
        rows,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      );
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, count);
    },
    resize(
      width: number,
      height: number,
      scale: number,
      stride: number,
      fieldRows: number,
      step: number,
      grains: readonly Grain[],
    ) {
      columns = stride;
      rows = fieldRows;
      count = grains.length;
      pixels = new Uint8Array(columns * rows * 4);
      const positions = new Float32Array(count * 4);
      grains.forEach((grain, i) => {
        positions.set(grain, i * 4);
      });
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(extent, width, height);
      gl.uniform2f(fieldSize, columns, rows);
      gl.uniform1f(cellSize, step);
      gl.uniform1f(pixelRatio, scale);
      gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        columns,
        rows,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      );
    },
  };
}
