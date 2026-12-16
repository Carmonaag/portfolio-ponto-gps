import type { Workplace } from "../types";

const EARTH_RADIUS_METERS = 6_371_000;
export const MAX_GPS_ACCURACY_METERS = 100;

export interface GpsReading {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dPhi = toRad(lat2 - lat1);
  const dLambda = toRad(lon2 - lon1);

  const a =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export function findNearestWorkplace(
  latitude: number,
  longitude: number,
  workplaces: Workplace[],
): { workplace: Workplace; distanceMeters: number } | null {
  if (workplaces.length === 0) return null;
  let best = {
    workplace: workplaces[0],
    distanceMeters: haversineDistanceMeters(
      latitude,
      longitude,
      workplaces[0].latitude,
      workplaces[0].longitude,
    ),
  };

  for (let i = 1; i < workplaces.length; i += 1) {
    const wp = workplaces[i];
    const dist = haversineDistanceMeters(latitude, longitude, wp.latitude, wp.longitude);
    if (dist < best.distanceMeters) {
      best = { workplace: wp, distanceMeters: dist };
    }
  }
  return best;
}

export function getCurrentPositionAsync(): Promise<GpsReading> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Geolocalização não suportada neste navegador."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          timestamp: position.timestamp,
        });
      },
      (err) => {
        switch (err.code) {
          case err.PERMISSION_DENIED:
            reject(
              new Error(
                "Permissão de localização negada. Ative o GPS nas configurações do navegador para registrar o ponto.",
              ),
            );
            break;
          case err.POSITION_UNAVAILABLE:
            reject(
              new Error(
                "Localização indisponível no momento. Verifique se o GPS do dispositivo está ativo.",
              ),
            );
            break;
          case err.TIMEOUT:
            reject(
              new Error(
                "Tempo esgotado ao obter a localização. Tente atualizar o GPS novamente.",
              ),
            );
            break;
          default:
            reject(new Error("Não foi possível obter sua localização."));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12_000,
        maximumAge: 0,
      },
    );
  });
}

