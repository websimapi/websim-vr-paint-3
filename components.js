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


// --- VR Color Palette Component ---
AFRAME.registerComponent('vr-color-palette', {
    init: function () {
        const colors = [
            '#EF5350', '#EC407A', '#AB47BC', '#7E57C2', '#5C6BC0', '#42A5F5',
            '#29B6F6', '#26C6DA', '#26A69A', '#66BB6A', '#9CCC65', '#FFEE58',
            '#FFA726', '#FF7043', '#FFFFFF', '#000000'
        ];

        colors.forEach((color, index) => {
            const orb = document.createElement('a-sphere');
            const x = (index % 8) * 0.35 - 1.225; // 8 colors per row
            const y = Math.floor(index / 8) * -0.2; // Second row for remaining colors
            
            orb.setAttribute('position', `${x} ${y} 0.1`);
            orb.setAttribute('radius', '0.08');
            orb.setAttribute('color', color);
            orb.setAttribute('class', 'color-orb');
            orb.setAttribute('data-color', color);
            orb.setAttribute('animation__hover', 'property: scale; to: 1.2 1.2 1.2; startEvents: mouseenter; dur: 200');
            orb.setAttribute('animation__leave', 'property: scale; to: 1 1 1; startEvents: mouseleave; dur: 200');
            
            // Add click handler for VR
            orb.addEventListener('click', () => {
                VRPaint.localPlayerState.selectedColor = color;
                VRPaint.room.updatePresence({ color: color });
                
                // Visual feedback - make selected orb glow
                document.querySelectorAll('.color-orb').forEach(o => {
                    o.removeAttribute('animation__glow');
                });
                orb.setAttribute('animation__glow', 'property: components.material.material.emissive; to: #444; dur: 100; dir: alternate; loop: 3');
            });
            
            this.el.appendChild(orb);
        });
    }
});


// --- Enhanced Paint Controls Component ---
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
    
    // VR state
    this.rightHandPressed = false;
    this.leftHandPressed = false;
    
    // Bind event handlers
    this.onTriggerDown = this.onTriggerDown.bind(this);
    this.onTriggerUp = this.onTriggerUp.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onGripDown = this.onGripDown.bind(this);
    this.onGripUp = this.onGripUp.bind(this);

    const rightHand = document.getElementById('right-hand');
    const leftHand = document.getElementById('left-hand');
    
    // VR trigger events
    rightHand.addEventListener('triggerdown', this.onTriggerDown);
    rightHand.addEventListener('triggerup', this.onTriggerUp);
    leftHand.addEventListener('triggerdown', this.onTriggerDown);
    leftHand.addEventListener('triggerup', this.onTriggerUp);
    
    // VR grip events for additional controls
    rightHand.addEventListener('gripdown', this.onGripDown);
    rightHand.addEventListener('gripup', this.onGripUp);
    leftHand.addEventListener('gripdown', this.onGripDown);
    leftHand.addEventListener('gripup', this.onGripUp);
    
    const canvas = this.el.sceneEl.canvas;
    canvas.addEventListener('mousedown', this.onTriggerDown);
    canvas.addEventListener('mouseup', this.onTriggerUp);
    canvas.addEventListener('mousemove', this.onMouseMove);

    // Setup VR color palette
    const vrPalette = document.getElementById('vr-color-palette');
    vrPalette.setAttribute('vr-color-palette', '');
  },

  onGripDown: function(evt) {
    // Grip can be used for additional features like changing brush size
    console.log('Grip pressed on', evt.target.id);
  },

  onGripUp: function(evt) {
    console.log('Grip released on', evt.target.id);
  },

  onMouseMove: function(evt) {
      if (!this.el.sceneEl.is('vr-mode')) {
        this.mouse.x = (evt.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(evt.clientY / window.innerHeight) * 2 + 1;
      }
  },

  getPaintSourceTransform: function(sourceElement) {
    if (this.el.sceneEl.is('vr-mode')) {
      // Use the specific hand that triggered the event, or default to right hand
      const hand = sourceElement || document.getElementById('right-hand');
      return hand.object3D;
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
    if (evt.button && evt.button !== 0) return; // Only left mouse button for desktop
    
    // Determine which hand is painting
    const sourceElement = evt.target;
    
    this.drawing = true;
    this.currentLineId = `line-${VRPaint.room.clientId}-${Date.now()}`;
    
    const transform = this.getPaintSourceTransform(sourceElement);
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
    
    // Visual feedback in VR
    if (this.el.sceneEl.is('vr-mode')) {
        sourceElement.setAttribute('animation__paint', 'property: scale; to: 1.1 1.1 1.1; dur: 100; dir: alternate; loop: 2');
    }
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
    
    // Instead of using deep-level updates which can be complex,
    // we'll send the whole points object. `websim` is optimized for this.
    const currentLine = VRPaint.room.roomState.lines?.[this.currentLineId];
    if (currentLine) {
        const pointIndex = Object.keys(currentLine.points).length;
        const updatedPoints = { ...currentLine.points, [pointIndex]: newPoint };
        VRPaint.room.updateRoomState({ lines: { [this.currentLineId]: { points: updatedPoints } }});
    }
  }
});


// --- Draw Stroke Component ---
AFRAME.registerComponent('draw-stroke', {
    schema: {
        lineData: { type: 'asset' }
    },
    
    init: function () {
        this.pathString = '';
    },

    update: function () {
        const data = this.data.lineData;
        if (!data || !data.points) return;
        
        const points = Object.values(data.points);
        if (points.length < 2) return;

        // Convert points array to a space-separated string for meshline
        const newPathString = points.map(p => `${p.x} ${p.y} ${p.z}`).join(', ');

        // Only update the attribute if the path has actually changed
        if (newPathString !== this.pathString) {
            this.pathString = newPathString;
            this.el.setAttribute('meshline', {
                path: this.pathString,
                color: data.color || '#FFF',
                lineWidth: (data.brushSize || 0.01) * 20, // meshline lineWidth is different from tube radius
            });
        }
    },
    
    remove: function() {
       // No need to dispose geometry/material, A-Frame and meshline handle it.
    }
});