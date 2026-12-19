import * as THREE from 'three';

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function createNebulaTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Subtle cosmic violet-blue nebula cloud matching upper-right sky
  const g1 = ctx.createRadialGradient(size * 0.56, size * 0.46, 8, size * 0.5, size * 0.5, size * 0.5);
  g1.addColorStop(0, 'rgba(176, 194, 255, 0.44)');
  g1.addColorStop(0.24, 'rgba(116, 82, 224, 0.30)');
  g1.addColorStop(0.55, 'rgba(48, 78, 178, 0.12)');
  g1.addColorStop(1, 'rgba(3, 6, 15, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 24; i++) {
    const px = size * (0.24 + hash2(i, 1.3) * 0.56);
    const py = size * (0.22 + hash2(i, 4.7) * 0.56);
    const rad = size * (0.08 + hash2(i, 9.1) * 0.16);
    const cg = ctx.createRadialGradient(px, py, 2, px, py, rad);
    cg.addColorStop(0, i % 2 === 0 ? 'rgba(96, 165, 250, 0.11)' : 'rgba(167, 139, 250, 0.11)');
    cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, size, size);
  }

  // Bright star flare at nebula core
  const fx = size * 0.62;
  const fy = size * 0.44;
  const starGrad = ctx.createRadialGradient(fx, fy, 0, fx, fy, 34);
  starGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
  starGrad.addColorStop(0.16, 'rgba(219, 234, 254, 0.78)');
  starGrad.addColorStop(0.48, 'rgba(147, 197, 253, 0.16)');
  starGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = starGrad;
  ctx.fillRect(fx - 34, fy - 34, 68, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function latLonToVec3(lat, lon, radius) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

export class EarthHeroScene {
  constructor(canvas, onTelemetryUpdate = null) {
    this.canvas = canvas;
    this.onTelemetryUpdate = onTelemetryUpdate;
    this.isRunning = false;
    this.isPaused = false;
    this.rafId = null;
    this.pointer = { x: 0, y: 0 };
    this.drag = { active: false, lastX: 0, lastY: 0, velocityX: 0 };
    this.focusTarget = null;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this._init();
  }

  _init() {
    this.scene = new THREE.Scene();

    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 200);
    this._applyResponsiveCamera(width, height);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    const maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());

    // Realistic sunlight from upper-front-right illuminating the rotating globe
    const sunDir = new THREE.Vector3(4.5, 6.2, 6.0);
    const sunLight = new THREE.DirectionalLight(0xf6faff, 2.75);
    sunLight.position.copy(sunDir);
    this.scene.add(sunLight);

    // Subtle cool blue atmospheric bounce fill
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.72);
    rimLight.position.set(-5.0, 3.2, -1.8);
    this.scene.add(rimLight);

    const ambient = new THREE.AmbientLight(0x1b2d52, 0.55);
    this.scene.add(ambient);

    // Starfield & cosmic nebula backdrop
    this._buildStarfield();
    this._buildNebula();

    // Real 3D Satellite Earth Globe positioned along the lower horizon
    this.earthRadius = 4.95;
    this.earthGroup = new THREE.Group();
    this.earthGroup.position.set(0, -4.92, -0.35);
    this.earthGroup.rotation.z = -0.09;
    // Tilt forward (-X) so tropical/mid-latitude continents & Nusantara face the upper horizon instead of the Arctic ice cap
    this.earthGroup.rotation.x = -0.72;
    this.scene.add(this.earthGroup);

    const loader = new THREE.TextureLoader();

    const colorMap = loader.load('/textures/earth_atmos_2048.jpg');
    colorMap.colorSpace = THREE.SRGBColorSpace;
    colorMap.anisotropy = maxAniso;

    const normalMap = loader.load('/textures/earth_normal_2048.jpg');
    normalMap.anisotropy = maxAniso;

    const specularMap = loader.load('/textures/earth_specular_2048.jpg');
    specularMap.anisotropy = maxAniso;

    const cloudMap = loader.load('/textures/earth_clouds_1024.png');
    cloudMap.colorSpace = THREE.SRGBColorSpace;
    cloudMap.anisotropy = maxAniso;

    // Main Earth Sphere with real NASA Blue Marble satellite photography
    const earthGeo = new THREE.SphereGeometry(this.earthRadius, 128, 128);
    const earthMat = new THREE.MeshPhongMaterial({
      map: colorMap,
      normalMap: normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      specularMap: specularMap,
      specular: new THREE.Color(0x4b8ec4),
      shininess: 22,
    });
    this.earthMesh = new THREE.Mesh(earthGeo, earthMat);
    this.earthMesh.rotation.y = -3.48;
    this.earthGroup.add(this.earthMesh);

    // Real NASA swirling satellite cloud cover layer
    const cloudGeo = new THREE.SphereGeometry(this.earthRadius * 1.007, 96, 96);
    const cloudMat = new THREE.MeshPhongMaterial({
      map: cloudMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    this.cloudMesh.rotation.y = -3.35;
    this.earthGroup.add(this.cloudMesh);

    // Pulsing geospatial beacon pinned at Kota Tegal (-6.8694, 109.1256)
    this._buildTegalBeacon();

    // Seamless inner Rayleigh atmospheric scattering rim (FrontSide, hugs surface tightly)
    const innerAtmoGeo = new THREE.SphereGeometry(this.earthRadius * 1.012, 96, 96);
    const innerAtmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x52c8ff) },
        uSunDir: { value: sunDir.clone().normalize() },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vWorldNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPosition.xyz;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform vec3 uSunDir;
        varying vec3 vNormal;
        varying vec3 vWorldNormal;
        varying vec3 vViewPos;
        void main() {
          vec3 viewDir = normalize(vViewPos);
          float ndotv = max(dot(vNormal, viewDir), 0.0);
          float fresnel = pow(1.0 - ndotv, 4.2);
          float sunFactor = smoothstep(-0.35, 0.65, dot(vWorldNormal, uSunDir));
          float alpha = fresnel * (0.45 + 0.75 * sunFactor);
          vec3 col = mix(uColor, vec3(0.75, 0.93, 1.0), fresnel * 0.6);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.earthGroup.add(new THREE.Mesh(innerAtmoGeo, innerAtmoMat));

    // Tight, seamless outer atmospheric corona (BackSide, zero detached ring gap)
    const outerAtmoGeo = new THREE.SphereGeometry(this.earthRadius * 1.048, 96, 96);
    const outerAtmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uGlowColor: { value: new THREE.Color(0x38bdf8) },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPosition.xyz;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uGlowColor;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vec3 viewDir = normalize(vViewPos);
          float edge = clamp(dot(vNormal, -viewDir), 0.0, 1.0);
          float halo = pow(1.0 - edge, 4.8) * 1.15;
          gl_FragColor = vec4(uGlowColor, halo);
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.earthGroup.add(new THREE.Mesh(outerAtmoGeo, outerAtmoMat));

    this._bindEvents();
    this.start();
  }

  _applyResponsiveCamera(width, height) {
    const aspect = width / Math.max(1, height);
    const baseY = aspect > 1.75 ? 1.52 : aspect < 0.85 ? 1.25 : 1.42;
    const baseZ = aspect < 0.85 ? 8.1 : 6.85;
    this.baseCameraY = baseY;
    this.baseCameraZ = baseZ;
    this.camera.aspect = aspect;
    this.camera.position.set(0, baseY, baseZ);
    this.camera.lookAt(0, 0.88, 0);
    this.camera.updateProjectionMatrix();
  }

  _buildStarfield() {
    const count = 2800;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);

    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xdbeafe),
      new THREE.Color(0xc4b5fd),
      new THREE.Color(0xfef3c7),
    ];

    for (let i = 0; i < count; i++) {
      const r = 24 + Math.random() * 52;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) - 8;

      const c = palette[Math.floor(Math.random() * palette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      sizes[i] = Math.random() < 0.08 ? 2.6 + Math.random() * 2.4 : 0.9 + Math.random() * 1.5;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.starUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.starUniforms,
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        varying vec3 vColor;
        varying float vTwinkle;
        uniform float uTime;
        uniform float uPixelRatio;
        void main() {
          vColor = color;
          vTwinkle = 0.62 + 0.38 * sin(uTime * 1.6 + aPhase);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (30.0 / -mvPosition.z);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          float dist = length(gl_PointCoord - vec2(0.5));
          if (dist > 0.5) discard;
          float alpha = smoothstep(0.5, 0.04, dist) * vTwinkle;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
      transparent: true,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.starField = new THREE.Points(geo, mat);
    this.scene.add(this.starField);
  }

  _buildNebula() {
    const tex = createNebulaTexture();
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.9,
    });

    this.nebulaSprite = new THREE.Sprite(mat);
    this.nebulaSprite.position.set(6.4, 3.1, -13);
    this.nebulaSprite.scale.set(13.5, 10.5, 1);
    this.scene.add(this.nebulaSprite);

    const secondaryMat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.25,
    });
    const secondary = new THREE.Sprite(secondaryMat);
    secondary.position.set(-4.4, 3.8, -17);
    secondary.scale.set(11, 8, 1);
    this.scene.add(secondary);
  }

  _buildTegalBeacon() {
    const pos = latLonToVec3(-6.8694, 109.1256, this.earthRadius * 1.011);
    const beaconGroup = new THREE.Group();
    beaconGroup.position.copy(pos);
    beaconGroup.lookAt(pos.clone().multiplyScalar(2));

    const dotGeo = new THREE.SphereGeometry(0.042, 16, 16);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
    beaconGroup.add(new THREE.Mesh(dotGeo, dotMat));

    const ringGeo = new THREE.RingGeometry(0.062, 0.095, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    this.beaconRing = new THREE.Mesh(ringGeo, ringMat);
    beaconGroup.add(this.beaconRing);

    this.earthMesh.add(beaconGroup);
  }

  _bindEvents() {
    this._onResize = () => {
      const width = this.canvas.clientWidth || window.innerWidth;
      const height = this.canvas.clientHeight || window.innerHeight;
      if (width === 0 || height === 0) return;
      this._applyResponsiveCamera(width, height);
      this.renderer.setSize(width, height, false);
    };

    this._onPointerMove = (e) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = -(e.clientY / window.innerHeight) * 2 + 1;
      this.pointer.x = nx;
      this.pointer.y = ny;

      if (this.drag.active) {
        const dx = e.clientX - this.drag.lastX;
        const dy = e.clientY - this.drag.lastY;
        this.drag.lastX = e.clientX;
        this.drag.lastY = e.clientY;
        this.drag.velocityX = dx * 0.0045;
        this.earthMesh.rotation.y += this.drag.velocityX;
        this.cloudMesh.rotation.y += this.drag.velocityX * 1.03;
        this.earthGroup.rotation.x = Math.max(-1.05, Math.min(0.35, this.earthGroup.rotation.x + dy * 0.002));
      }
    };

    this._onPointerDown = (e) => {
      if (e.target !== this.canvas) return;
      this.drag.active = true;
      this.drag.lastX = e.clientX;
      this.drag.lastY = e.clientY;
      this.focusTarget = null;
    };

    this._onPointerUp = () => {
      this.drag.active = false;
    };

    window.addEventListener('resize', this._onResize);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointerup', this._onPointerUp);
  }

  focusOnTegal() {
    this.focusTarget = { y: -3.48, tiltX: -0.72 };
  }

  flyToTegal(onComplete) {
    if (this.reducedMotion || this.flyTransition) {
      if (onComplete) onComplete();
      return;
    }
    this.flyTransition = {
      startTime: performance.now(),
      duration: 520,
      startZ: this.camera.position.z,
      startY: this.earthMesh.rotation.y,
      startTiltX: this.earthGroup.rotation.x,
      onComplete,
    };
  }

  togglePause() {
    this.isPaused = !this.isPaused;
    return this.isPaused;
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.clock = new THREE.Clock();
    this._loop();
  }

  stop() {
    this.isRunning = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  _loop() {
    if (!this.isRunning) return;
    this.rafId = requestAnimationFrame(() => this._loop());

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.getElapsedTime();
    this.starUniforms.uTime.value = elapsed;

    if (this.flyTransition) {
      const tr = this.flyTransition;
      const t = Math.min(1, (performance.now() - tr.startTime) / tr.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.earthMesh.rotation.y = tr.startY + (-3.48 - tr.startY) * ease;
      this.earthGroup.rotation.x = tr.startTiltX + (-0.72 - tr.startTiltX) * ease;
      this.cloudMesh.rotation.y += dt * 0.14;
      this.camera.position.z = tr.startZ + (4.5 - tr.startZ) * ease;
      this.camera.lookAt(0, 0.88 - 0.42 * ease, 0);

      if (t >= 1) {
        this.flyTransition = null;
        this.camera.position.z = this.baseCameraZ || 6.85;
        this.camera.lookAt(0, 0.88, 0);
        if (tr.onComplete) tr.onComplete();
      }
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (!this.isPaused && !this.drag.active) {
      const baseSpeed = this.reducedMotion ? 0.025 : 0.09;
      if (this.focusTarget !== null) {
        const diffY = this.focusTarget.y - this.earthMesh.rotation.y;
        const diffX = this.focusTarget.tiltX - this.earthGroup.rotation.x;
        this.earthMesh.rotation.y += diffY * Math.min(1, dt * 3.5);
        this.earthGroup.rotation.x += diffX * Math.min(1, dt * 3.5);
        this.cloudMesh.rotation.y += dt * (baseSpeed * 1.25);
        if (Math.abs(diffY) < 0.008 && Math.abs(diffX) < 0.008) this.focusTarget = null;
      } else {
        this.earthMesh.rotation.y += dt * baseSpeed + this.drag.velocityX;
        this.cloudMesh.rotation.y += dt * (baseSpeed * 1.2) + this.drag.velocityX * 1.03;
        this.drag.velocityX *= 0.93;
      }
    }

    this.starField.rotation.y = elapsed * 0.005;

    if (!this.reducedMotion) {
      this.camera.position.x += (this.pointer.x * 0.2 - this.camera.position.x) * 0.03;
      this.camera.position.y += (this.baseCameraY + this.pointer.y * 0.1 - this.camera.position.y) * 0.03;
      this.camera.lookAt(0, 0.88, 0);
    }

    if (this.beaconRing) {
      const pulse = 1 + ((elapsed * 1.2) % 1) * 1.9;
      this.beaconRing.scale.set(pulse, pulse, 1);
      this.beaconRing.material.opacity = Math.max(0, 1 - ((elapsed * 1.2) % 1));
    }

    if (this.onTelemetryUpdate && Math.floor(elapsed * 5) !== this._lastTick) {
      this._lastTick = Math.floor(elapsed * 5);
      const rawDeg = (((-this.earthMesh.rotation.y * 180) / Math.PI - 90) % 360 + 540) % 360 - 180;
      this.onTelemetryUpdate({ lon: rawDeg });
    }

    this.renderer.render(this.scene, this.camera);
  }
}
