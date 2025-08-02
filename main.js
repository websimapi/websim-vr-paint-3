import "./components.js";

const room = new WebsimSocket();
const sceneEl = document.querySelector('a-scene');
const networkPlayersEl = document.getElementById('network-players');
const paintContainerEl = document.getElementById('paint-container');
const playerRigEl = document.getElementById('player-rig');

let localPlayerState = {
  selectedColor: '#FFFFFF',
  brushSize: 0.01
};

// --- Color Palette UI ---
const colorPalette = document.getElementById('color-palette');
const swatches = document.querySelectorAll('.color-swatch');

function selectSwatch(swatch) {
  swatches.forEach(s => s.classList.remove('selected'));
  swatch.classList.add('selected');
  localPlayerState.selectedColor = swatch.dataset.color;
  room.updatePresence({ color: localPlayerState.selectedColor });
}

colorPalette.addEventListener('click', (e) => {
  if (e.target.classList.contains('color-swatch')) {
    selectSwatch(e.target);
  }
});
selectSwatch(document.querySelector('.color-swatch[data-color="#FFFFFF"]'));

// Add keyboard shortcuts for VR testing
document.addEventListener('keydown', (e) => {
    if (e.key >= '1' && e.key <= '9') {
        const index = parseInt(e.key) - 1;
        const swatch = swatches[index];
        if (swatch) {
            selectSwatch(swatch);
        }
    }
});

// --- Multiplayer Logic ---
function getLocalPlayerTransforms() {
    const head = document.getElementById('player-head');
    const leftHand = document.getElementById('left-hand');
    const rightHand = document.getElementById('right-hand');

    const getTransform = (el) => {
        if (!el || !el.object3D) return null;
        return {
            pos: el.object3D.position.toArray(),
            rot: el.object3D.quaternion.toArray(),
            visible: el.getAttribute('visible') !== false
        };
    };

    return {
        head: getTransform(head),
        leftHand: getTransform(leftHand),
        rightHand: getTransform(rightHand),
    };
}

function updatePlayerAvatar(clientId, presence) {
    let playerEl = document.getElementById(clientId);
    if (!playerEl) {
        console.log(`Creating avatar for ${clientId}`);
        playerEl = document.createElement('a-entity');
        playerEl.id = clientId;
        playerEl.setAttribute('player-avatar', '');
        networkPlayersEl.appendChild(playerEl);
    }
    playerEl.setAttribute('player-avatar', { presence });
}

function removePlayerAvatar(clientId) {
    const playerEl = document.getElementById(clientId);
    if (playerEl) {
        playerEl.remove();
    }
}

function renderPaintStroke(lineId, lineData) {
    let lineEl = document.getElementById(lineId);
    if (!lineEl) {
        lineEl = document.createElement('a-entity');
        lineEl.id = lineId;
        paintContainerEl.appendChild(lineEl);
    }
    lineEl.setAttribute('draw-stroke', { lineData });
}

function removePaintStroke(lineId) {
    const lineEl = document.getElementById(lineId);
    if (lineEl) {
        lineEl.remove();
    }
}

async function main() {
  await room.initialize();
  
  const initialPresence = {
    ...getLocalPlayerTransforms(),
    color: localPlayerState.selectedColor,
  };
  room.updatePresence(initialPresence);

  room.subscribePresence((presence) => {
    for (const clientId in presence) {
      if (clientId === room.clientId) continue;
      
      const clientPeer = room.peers[clientId];
      if (clientPeer) { // If peer exists, update avatar
        updatePlayerAvatar(clientId, presence[clientId]);
      } else { // If peer doesn't exist, they've disconnected
        removePlayerAvatar(clientId);
      }
    }

    // Clean up avatars for any peers that are no longer present
    for(const child of networkPlayersEl.children) {
        if (!room.peers[child.id]) {
            removePlayerAvatar(child.id);
        }
    }
  });

  room.subscribeRoomState((roomState) => {
      const lines = roomState.lines || {};
      const renderedLineIds = new Set();

      for (const lineId in lines) {
          const lineData = lines[lineId];
          if (lineData) {
              renderPaintStroke(lineId, lineData);
              renderedLineIds.add(lineId);
          } else {
              removePaintStroke(lineId);
          }
      }

      // Clean up any deleted lines that are still in the DOM
      for(const child of paintContainerEl.children) {
          if (!renderedLineIds.has(child.id)) {
              removePaintStroke(child.id);
          }
      }
  });

  // Start game loop
  sceneEl.addEventListener('loaded', () => {
    console.log('Scene loaded, starting game loop');
    
    // Add VR mode detection
    sceneEl.addEventListener('enter-vr', () => {
      console.log('Entered VR mode');
      document.body.classList.add('vr-mode');
    });
    
    sceneEl.addEventListener('exit-vr', () => {
      console.log('Exited VR mode');
      document.body.classList.remove('vr-mode');
    });
    
    setInterval(() => {
        room.updatePresence(getLocalPlayerTransforms());
    }, 100 / 3); // 30fps
  });
}

main();

// Expose global state and room for components
window.VRPaint = {
    room,
    localPlayerState,
};