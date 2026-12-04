/**
 * SAATH — Interactive Leaflet + OpenStreetMap Controller
 * Respects OpenStreetMap tile usage policy and includes graceful tile-failure fallback.
 */

import { buildOpenStreetMapUrl } from "./utils.js";

export function createSaathMap({
  containerId,
  tileFallbackId,
  fallbackCoordsId,
  fallbackOsmLinkId
}) {
  const container = document.getElementById(containerId);
  const fallbackEl = document.getElementById(tileFallbackId);
  const fallbackCoordsEl = document.getElementById(fallbackCoordsId);
  const fallbackOsmEl = document.getElementById(fallbackOsmLinkId);

  let recipientCoords = null;
  let requesterCoords = null;
  let recipientMarker = null;
  let requesterMarker = null;
  let accuracyCircle = null;
  let connectingLine = null;
  let hasCenteredRecipient = false;
  let tilesLoaded = 0;
  let tileErrors = 0;

  function updateFallbackCard() {
    if (!fallbackEl) return;
    if (recipientCoords) {
      if (fallbackCoordsEl) {
        fallbackCoordsEl.textContent = `Latitude: ${recipientCoords.lat.toFixed(6)}, Longitude: ${recipientCoords.lng.toFixed(6)} (±${Math.round(recipientCoords.accuracy || 0)} m)`;
      }
      if (fallbackOsmEl) {
        fallbackOsmEl.href = buildOpenStreetMapUrl(recipientCoords.lat, recipientCoords.lng);
      }
    } else if (fallbackCoordsEl) {
      fallbackCoordsEl.textContent = "Waiting for family member's coordinates...";
    }
  }

  if (!container || typeof window.L === "undefined") {
    if (fallbackEl) fallbackEl.classList.remove("d-none");
    return {
      setRecipientLocation(lat, lng, accuracy) {
        recipientCoords = { lat, lng, accuracy };
        updateFallbackCard();
      },
      setRequesterLocation(lat, lng) {
        requesterCoords = { lat, lng };
      },
      recenterOnRecipient() {},
      fitBothLocations() {},
      clearLocations() {
        recipientCoords = null;
        requesterCoords = null;
      },
      invalidateSize() {}
    };
  }

  const L = window.L;
  const map = L.map(container, {
    zoomControl: true
  }).setView([20.5937, 78.9629], 5);

  const tileLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
  });

  tileLayer.on("tileload", () => {
    tilesLoaded += 1;
    if (fallbackEl) fallbackEl.classList.add("d-none");
  });

  tileLayer.on("tileerror", () => {
    tileErrors += 1;
    if (tilesLoaded === 0 && tileErrors >= 3 && fallbackEl) {
      updateFallbackCard();
      fallbackEl.classList.remove("d-none");
    }
  });

  tileLayer.addTo(map);

  const familyIcon = L.divIcon({
    className: "",
    html: '<div class="saath-pin-family" title="Family Member"></div>',
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });

  const requesterIcon = L.divIcon({
    className: "",
    html: '<div class="saath-pin-requester" title="Your Location"></div>',
    iconSize: [20, 20],
    iconAnchor: [10, 10]
  });

  function updateConnectingLine() {
    if (connectingLine) {
      map.removeLayer(connectingLine);
      connectingLine = null;
    }
    if (recipientCoords && requesterCoords) {
      connectingLine = L.polyline(
        [
          [requesterCoords.lat, requesterCoords.lng],
          [recipientCoords.lat, recipientCoords.lng]
        ],
        {
          color: "#0f766e",
          weight: 3,
          dashArray: "8, 8",
          opacity: 0.85
        }
      ).addTo(map);
    }
  }

  return {
    setRecipientLocation(lat, lng, accuracy = 20, popupText = "Family Member") {
      recipientCoords = { lat, lng, accuracy };
      updateFallbackCard();

      if (!recipientMarker) {
        recipientMarker = L.marker([lat, lng], { icon: familyIcon })
          .addTo(map)
          .bindPopup(popupText);
      } else {
        recipientMarker.setLatLng([lat, lng]).setPopupContent(popupText);
      }

      if (typeof accuracy === "number" && accuracy >= 0) {
        if (!accuracyCircle) {
          accuracyCircle = L.circle([lat, lng], {
            radius: accuracy,
            color: "#ea580c",
            fillColor: "#fb923c",
            fillOpacity: 0.16,
            weight: 1.5
          }).addTo(map);
        } else {
          accuracyCircle.setLatLng([lat, lng]).setRadius(accuracy);
        }
      }

      if (!hasCenteredRecipient) {
        map.setView([lat, lng], 16);
        hasCenteredRecipient = true;
      }

      updateConnectingLine();
    },

    setRequesterLocation(lat, lng) {
      requesterCoords = { lat, lng };
      if (!requesterMarker) {
        requesterMarker = L.marker([lat, lng], { icon: requesterIcon })
          .addTo(map)
          .bindPopup("Your Location");
      } else {
        requesterMarker.setLatLng([lat, lng]);
      }
      updateConnectingLine();
    },

    recenterOnRecipient() {
      if (recipientCoords) {
        map.setView([recipientCoords.lat, recipientCoords.lng], Math.max(map.getZoom(), 16));
      }
    },

    fitBothLocations() {
      if (recipientCoords && requesterCoords) {
        const bounds = L.latLngBounds(
          [recipientCoords.lat, recipientCoords.lng],
          [requesterCoords.lat, requesterCoords.lng]
        );
        map.fitBounds(bounds.pad(0.25), { maxZoom: 17 });
      } else if (recipientCoords) {
        this.recenterOnRecipient();
      }
    },

    clearLocations() {
      recipientCoords = null;
      hasCenteredRecipient = false;
      if (recipientMarker) {
        map.removeLayer(recipientMarker);
        recipientMarker = null;
      }
      if (accuracyCircle) {
        map.removeLayer(accuracyCircle);
        accuracyCircle = null;
      }
      if (connectingLine) {
        map.removeLayer(connectingLine);
        connectingLine = null;
      }
      updateFallbackCard();
    },

    invalidateSize() {
      map.invalidateSize();
    }
  };
}
