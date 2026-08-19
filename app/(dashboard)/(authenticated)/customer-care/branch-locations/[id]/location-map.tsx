"use client";

import * as React from "react";
import L from "leaflet";
import { useI18n } from "@/components/providers/i18n-provider";
import { Info } from "lucide-react";

// Leaflet CSS is loaded via CDN in the component

interface LocationMapProps {
    latitude: number;
    longitude: number;
    onLocationSelect: (lat: number, lng: number) => void;
}

export default function LocationMap({
    latitude,
    longitude,
    onLocationSelect,
}: LocationMapProps) {
    const { translate } = useI18n();
    const mapContainerRef = React.useRef<HTMLDivElement>(null);
    const mapRef = React.useRef<L.Map | null>(null);
    const markerRef = React.useRef<L.Marker | null>(null);

    // Default to Malawi coordinates if no location set
    const defaultLat = latitude || -13.9626;
    const defaultLng = longitude || 33.7741;
    const hasLocation = latitude !== 0 || longitude !== 0;

    React.useEffect(() => {
        // Load Leaflet CSS dynamically
        if (!document.querySelector('link[href*="leaflet.css"]')) {
            const link = document.createElement("link");
            link.rel = "stylesheet";
            link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
            link.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
            link.crossOrigin = "";
            document.head.appendChild(link);
        }

        // Fix for default marker icon
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        delete (L.Icon.Default.prototype as any)._getIconUrl;
        L.Icon.Default.mergeOptions({
            iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
            iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
            shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
        });

        // Initialize map
        if (mapContainerRef.current && !mapRef.current) {
            mapRef.current = L.map(mapContainerRef.current).setView(
                [defaultLat, defaultLng],
                hasLocation ? 15 : 7
            );

            L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
                attribution:
                    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            }).addTo(mapRef.current);

            // Add click handler
            mapRef.current.on("click", (e: L.LeafletMouseEvent) => {
                const { lat, lng } = e.latlng;
                onLocationSelect(lat, lng);
            });

            // Add initial marker if location exists
            if (hasLocation) {
                markerRef.current = L.marker([latitude, longitude]).addTo(mapRef.current);
            }
        }

        return () => {
            if (mapRef.current) {
                mapRef.current.remove();
                mapRef.current = null;
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Update marker when coordinates change
    React.useEffect(() => {
        if (mapRef.current && (latitude !== 0 || longitude !== 0)) {
            // Remove old marker
            if (markerRef.current) {
                markerRef.current.remove();
            }
            // Add new marker
            markerRef.current = L.marker([latitude, longitude]).addTo(mapRef.current);
            // Pan to new location
            mapRef.current.setView([latitude, longitude], 15);
        }
    }, [latitude, longitude]);

    return (
        <div className="relative">
            <div
                ref={mapContainerRef}
                style={{ height: "400px", width: "100%", borderRadius: "0.5rem" }}
                className="z-0"
            />
            <div className="absolute bottom-3 left-3 bg-white/90 backdrop-blur-md px-3 py-1.5 rounded-full text-xs font-semibold border border-amber-200 shadow-md z-[1000] flex items-center gap-2 text-amber-800">
                <Info className="w-3.5 h-3.5" />
                {translate("common.map.pinTip") || "Click on the map to set location"}
            </div>
        </div>
    );
}
