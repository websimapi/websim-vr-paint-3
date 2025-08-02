// --- Player Avatar Component ---
AFRAME.registerComponent('player-avatar', {
  schema: {
    presence: { type: 'asset' } // Using 'asset' as a trick to pass object
  },
  
  init: function () {
    this.head = document.createElement('a-box');
    this.head.setAttribute('color', '#555');
    this.head.setAttribute('scale', '0.2 0.25 0.2');
    this.el.appendChild(this.head);

    this.leftHand = document.createElement('a-sphere');
    this.leftHand.setAttribute('radius', '0.05');
    this.el.appendChild(this.leftHand);

    this.rightHand = document.createElement('a-sphere');
    this.rightHand.setAttribute('radius', '0.05');
    this.el.appendChild(this.rightHand);
  },

  update: function () {
    const p = this.data.presence;
    if (!p) return;

    const updateTransform = (el, transform) => {
        if (transform && transform.pos && transform.rot) {
            el.object3D.visible = true;
            el.object3D.position.fromArray(transform.pos);
            el.object3D.quaternion.fromArray(transform.rot);
        } else {
            el.object3D.visible = false;
        }
    };
    
    updateTransform(this.head, p.head);
    updateTransform(this.leftHand, p.leftHand);
    updateTransform(this.rightHand, p.rightHand);
    
    this.leftHand.setAttribute('color', p.color || '#FFF');
    this.rightHand.setAttribute('color', p.color || '#FFF');
  }
});


// --- Paint Controls Component ---
AFRAME.registerComponent('paint-controls', {
  init: function () {
    this.drawing = false;
    this.currentLineId = null;
    this.lastPointTime = 0;
    this.pointInterval = 50; // ms between points

    // For desktop
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.intersection = new THREE.Vector3();
    this.camera = this.el.sceneEl.camera;
    this.environment = document.getElementById('environment');
    
    // Bind event handlers
    this.onTriggerDown = this.onTriggerDown.bind(this);
    this.onTriggerUp = this.onTriggerUp.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);

    const rightHand = document.getElementById('right-hand');
    // For controllers
    rightHand.addEventListener('triggerdown', this.onTriggerDown);
    rightHand.addEventListener('triggerup', this.onTriggerUp);
    
    // For hand tracking
    rightHand.addEventListener('pinchstarted', this.onTriggerDown);
    rightHand.addEventListener('pinchended', this.onTriggerUp);

    const canvas = this.el.sceneEl.canvas;
    canvas.addEventListener('mousedown', this.onTriggerDown);
    canvas.addEventListener('mouseup', this.onTriggerUp);
    canvas.addEventListener('mousemove', this.onMouseMove);
  },

  onMouseMove: function(evt) {
      if (!this.el.sceneEl.is('vr-mode')) {
        this.mouse.x = (evt.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(evt.clientY / window.innerHeight) * 2 + 1;
      }
  },

  getPaintSourceTransform: function() {
    if (this.el.sceneEl.is('vr-mode')) {
      const rightHand = document.getElementById('right-hand');
      
      // For hand tracking, use the index finger tip for a more natural feel.
      // A-Frame automatically adds joint entities as children of the hand entity.
      const indexTip = document.querySelector('#right-hand-index-finger-tip');
      
      if (indexTip && indexTip.object3D.visible) {
        return indexTip.object3D;
      }
      
      // Fallback to the hand/controller position.
      return rightHand.object3D;
    } else {
      // Desktop: Raycast from camera to the environment ground
      this.raycaster.setFromCamera(this.mouse, this.camera);
      
      const groundMesh = this.environment?.getObject3D('ground');
      if (groundMesh) {
          const intersects = this.raycaster.intersectObject(groundMesh);
          if (intersects.length > 0) {
              this.intersection.copy(intersects[0].point);
          } else {
              // Fallback if no intersection with ground: use a plane at y=0
              const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
              this.raycaster.ray.intersectPlane(plane, this.intersection);
          }
      } else {
          // Fallback if environment not ready: use a plane at y=0
          const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
          this.raycaster.ray.intersectPlane(plane, this.intersection);
      }
      
      const obj = new THREE.Object3D();
      obj.position.copy(this.intersection);
      // Add a small offset so the line is drawn slightly above the ground
      obj.position.y += 0.02;
      return obj;
    }
  },

  onTriggerDown: function (evt) {
    if (evt.button && evt.button !== 0) return; // Only left mouse button
    this.drawing = true;
    this.currentLineId = `line-${VRPaint.room.clientId}-${Date.now()}`;
    
    const transform = this.getPaintSourceTransform();
    if (!transform) return;

    const newPoint = {
      x: transform.position.x,
      y: transform.position.y,
      z: transform.position.z,
    };
    
    const newLine = {
        owner: VRPaint.room.clientId,
        color: VRPaint.localPlayerState.selectedColor,
        brushSize: VRPaint.localPlayerState.brushSize,
        points: { 0: newPoint }
    };

    VRPaint.room.updateRoomState({ lines: { [this.currentLineId]: newLine }});
  },

  onTriggerUp: function () {
    this.drawing = false;
    this.currentLineId = null;
  },
  
  tick: function (time) {
    if (!this.drawing || !this.currentLineId) return;
    if (time - this.lastPointTime < this.pointInterval) return;
    this.lastPointTime = time;

    const transform = this.getPaintSourceTransform();
    if (!transform) return;

    const newPoint = {
      x: transform.position.x,
      y: transform.position.y,
      z: transform.position.z,
    };
    
    const currentLine = VRPaint.room.roomState.lines?.[this.currentLineId];
    if (currentLine) {
        const pointIndex = Object.keys(currentLine.points).length;
        const updatePath = `lines.${this.currentLineId}.points.${pointIndex}`;
        VRPaint.room.updateRoomState({ [updatePath]: newPoint });
    }
  }
});


// --- Draw Stroke Component ---
AFRAME.registerComponent('draw-stroke', {
    schema: {
        lineData: { type: 'asset' }
    },
    
    init: function () {
        this.line = null;
        this.points = [];
    },

    update: function () {
        const data = this.data.lineData;
        if (!data || !data.points) return;
        
        const newPoints = Object.values(data.points).map(p => new THREE.Vector3(p.x, p.y, p.z));

        // Only update if points have changed
        if (newPoints.length === this.points.length) return;
        this.points = newPoints;
        
        if (this.points.length < 2) return;

        const curve = new THREE.CatmullRomCurve3(this.points, false, 'catmullrom', 0.1);
        const geometry = new THREE.TubeGeometry(curve, this.points.length * 4, data.brushSize || 0.01, 8, false);
        const material = new THREE.MeshStandardMaterial({
            color: data.color || '#FFF',
            roughness: 0.7,
            metalness: 0.1,
        });

        if (!this.line) {
            this.line = new THREE.Mesh(geometry, material);
            this.el.setObject3D('mesh', this.line);
        } else {
            this.line.geometry.dispose();
            this.line.geometry = geometry;
            this.line.material.color.set(data.color || '#FFF');
        }
    },
    
    remove: function() {
        if (this.line) {
            this.line.geometry.dispose();
            this.line.material.dispose();
        }
    }
});