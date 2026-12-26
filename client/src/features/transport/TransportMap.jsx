import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export default function TransportMap({
    latitude,
    longitude,
    onSelect,
    readOnly = false,
}) {
    const container = useRef(null);
    const mapRef = useRef(null);
    const markerRef = useRef(null);
    const [tileError, setTileError] = useState(false);

    useEffect(() => {
        const map = L.map(container.current, {
            scrollWheelZoom: false,
        }).setView([23.8103, 90.4125], 12);

        mapRef.current = map;

        const tiles = L.tileLayer(
            "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
            {
                maxZoom: 19,
                attribution:
                    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            }
        ).addTo(map);

        tiles.on("tileerror", () => setTileError(true));

        if (!readOnly) {
            map.on("click", (event) => {
                onSelect({
                    latitude: event.latlng.lat,
                    longitude: event.latlng.lng,
                });
            });
        }

        const observer = new ResizeObserver(() => {
            map.invalidateSize();
        });

        observer.observe(container.current);

        return () => {
            observer.disconnect();
            map.remove();
            mapRef.current = null;
            markerRef.current = null;
        };
    }, [onSelect, readOnly]);

    useEffect(() => {
        const map = mapRef.current;

        if (!map) return;

        if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            latitude < -90 ||
            latitude > 90 ||
            longitude < -180 ||
            longitude > 180
        ) {
            markerRef.current?.remove();
            markerRef.current = null;
            return;
        }

        const point = [latitude, longitude];

        if (markerRef.current) {
            markerRef.current.setLatLng(point);
        } else {
            markerRef.current = L.circleMarker(point, {
                radius: 9,
                color: "#45142a",
                fillColor: "#ff9b21",
                fillOpacity: 1,
                weight: 3,
            })
                .addTo(map)
                .bindTooltip("Confirmed task location / selected pin");
        }

        if (readOnly) {
            map.setView(point, 16);
        } else {
            map.panTo(point);
        }
    }, [latitude, longitude, readOnly]);

    return (
        <div className="transport-map">
            <div
                ref={container}
                role="region"
                aria-label={
                    readOnly
                        ? "Saved task location map"
                        : "Location selection map"
                }
                className="transport-map-canvas"
            />

            {!readOnly && (
                <p className="transport-map-hint">
                    Click the map to select your location. You can also
                    enter the coordinates below.
                </p>
            )}

            {tileError && (
                <div className="warranty-alert warranty-alert-error">
                    Map tiles could not load. You can still use the saved
                    coordinates or enter your pin coordinates below.
                </div>
            )}
        </div>
    );
}