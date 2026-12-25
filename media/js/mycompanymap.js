document.addEventListener('DOMContentLoaded', async function () {
    const roots = document.querySelectorAll('.my-company-map-module[id^="mod-mycompanymap-"]');
    if (typeof ymaps3 === 'undefined' || !ymaps3.ready) {
        roots.forEach(root => {
            const placeholder = root.querySelector('.map-loading-placeholder');
            if (placeholder) { const id = root.id.replace('mod-mycompanymap-', ''); placeholder.textContent = window['modMyCompanyMapOptions' + id]?.messages?.loadError || 'Could not load the map.'; }
        });
        return;
    }
    for (const root of roots) {
    const moduleId = root.id.replace('mod-mycompanymap-', '');
    const options = window['modMyCompanyMapOptions' + moduleId];
    if (!options) continue;
    try {
    await ymaps3.ready;

    const { YMap, YMapDefaultSchemeLayer, YMapDefaultFeaturesLayer, YMapFeatureDataSource, YMapLayer, YMapMarker, YMapControls } = ymaps3;
    const mapContainer = document.getElementById(options.mapId);
    if (!mapContainer) continue;

    const sanitizeMarkerImageUrl = (url) => {
        const raw = String(url || '').trim();
        if (!raw) return '';
        try {
            const parsed = new URL(raw, window.location.href);
            if (['http:', 'https:'].includes(parsed.protocol)) {
                return parsed.href;
            }
        } catch (error) {}
        return '';
    };
    const markerImageUrl = options.markerSize === 'image' ? sanitizeMarkerImageUrl(options.markerImage) : '';
    const useCustomImageMarker = !options.customMarker && Boolean(markerImageUrl);
    const showZoomControl = options.showZoomControl !== false;
    const needDefaultUiTheme = (!options.customMarker && !useCustomImageMarker) || showZoomControl;
    const enableClustering = options.enableClustering !== false;

    const packages = [];
    if (enableClustering) packages.push('@yandex/ymaps3-clusterer@0.0.13');
    if (needDefaultUiTheme) packages.push('@yandex/ymaps3-default-ui-theme@0.0.25');
    if (packages.length > 0) {
        ymaps3.import.registerCdn('https://cdn.jsdelivr.net/npm/{package}', packages);
    }
    const [{ YMapDefaultMarker, YMapZoomControl }, { YMapClusterer, clusterByGrid }] = await Promise.all([
        needDefaultUiTheme ? ymaps3.import('@yandex/ymaps3-default-ui-theme') : Promise.resolve({}),
        enableClustering ? ymaps3.import('@yandex/ymaps3-clusterer') : Promise.resolve({})
    ]);

    const allCoords = [];
    let currentBalloon = null;
    const allFeatures = [];

    options.companies.forEach(company => {
        if (Array.isArray(company.coords) && company.coords.length === 2 &&
            typeof company.coords[0] === 'number' && typeof company.coords[1] === 'number')
        {
            allCoords.push(company.coords);
            allFeatures.push({
                type: 'Feature',
                id: company.id,
                geometry: { type: 'Point', coordinates: company.coords },
                properties: { ...company }
            });
        }
    });

    const viewportMode = options.viewportMode === 'fixed' ? 'fixed' : 'auto';
    let defaultCenter = options.defaultCenter || [37.618423, 55.751244];
    let defaultZoom = Math.max(1, Math.min(19, Number(options.defaultZoom) || 10));

    function getBounds(coordinates) {
        if (!coordinates || coordinates.length === 0) return null;
        let minLat = Infinity, minLng = Infinity;
        let maxLat = -Infinity, maxLng = -Infinity;
        for (const coords of coordinates) {
            if (!Array.isArray(coords) || coords.length !== 2 || typeof coords[0] !== 'number' || typeof coords[1] !== 'number' || !isFinite(coords[0]) || !isFinite(coords[1])) {
                continue;
            }
            const lng = coords[0];
            const lat = coords[1];
            if (lat < minLat) minLat = lat;
            if (lat > maxLat) maxLat = lat;
            if (lng < minLng) minLng = lng;
            if (lng > maxLng) maxLng = lng;
        }
        if (!isFinite(minLng) || !isFinite(minLat) || !isFinite(maxLng) || !isFinite(maxLat)) {
            return null;
        }
        const epsilon = 1e-6;
        if (Math.abs(maxLng - minLng) < epsilon && Math.abs(maxLat - minLat) < epsilon) {
            maxLng += epsilon;
            maxLat += epsilon;
            minLng -= epsilon;
            minLat -= epsilon;
        }
        return [ [minLng, minLat], [maxLng, maxLat] ];
    }

    function getCoordsCenter(coordinates) {
        if (!coordinates || coordinates.length === 0) return null;
        if (coordinates.length === 1) return coordinates[0];
        const bounds = getBounds(coordinates);
        if (!bounds) return coordinates[0];
        return [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2];
    }

    const initialCenter = (options.hasDefaultCenter === false && allCoords.length > 0)
        ? (getCoordsCenter(allCoords) || defaultCenter)
        : defaultCenter;

    let mapOptions = {
        location: {
            center: initialCenter,
            zoom: defaultZoom
        },
        margin: [60, 60, 60, 60]
    };
    if (mapContainer.clientWidth > 0 && mapContainer.clientHeight > 0) {
        const marginPx = Math.max(64, Math.min(120, Math.min(mapContainer.clientWidth, mapContainer.clientHeight) * 0.23));
        mapOptions.margin = [marginPx, marginPx, marginPx, marginPx];
    }

    // Optional floating content can reserve visible space when fitting bounds.
    const overlay = options.overlaySelector ? root.querySelector(options.overlaySelector) : null;
    if (overlay) {
        const mapRect = mapContainer.getBoundingClientRect();
        const overlayRect = overlay.getBoundingClientRect();
        const bottomInset = Math.max(0, mapRect.bottom - overlayRect.top);
        mapOptions.margin = [64, 64, Math.max(0, Math.min(mapRect.height - 100, bottomInset + 40)), 64];
    }

    const loading = mapContainer.querySelector('.map-loading-placeholder');
    if (loading) loading.hidden = true;
    const map = new YMap(mapContainer, mapOptions);
    map.addChild(new YMapDefaultSchemeLayer({}));
    if (options.showDefaultFeatures !== false) {
        map.addChild(new YMapDefaultFeaturesLayer({}));
    }
    if (showZoomControl && YMapZoomControl && YMapControls) {
        map.addChild(new YMapControls({ position: 'right' }).addChild(new YMapZoomControl({})));
    }
    // Keep company pins on their own source so they remain visible when Yandex POIs are hidden.
    const markerSource = 'mycompanymap-source-' + moduleId;
    map.addChild(new YMapFeatureDataSource({ id: markerSource }));
    map.addChild(new YMapLayer({ source: markerSource, type: 'markers', zIndex: 1800 }));

    const allowedMarkerSizes = ['normal', 'small', 'micro'];
    const markerSize = allowedMarkerSizes.includes(options.markerSize) ? options.markerSize : 'normal';
    const markerTitleMode = ['always', 'hover', 'none'].includes(options.markerTitleMode) ? options.markerTitleMode : 'always';
    const markerImageSize = Math.max(16, Math.min(128, Number(options.markerImageSize) || 40));

    const getBalloonOffsetPx = () => {
        if (options.customMarker) return 36;
        if (useCustomImageMarker) return markerImageSize + 12;
        if (markerSize === 'normal') return 66;
        if (markerSize === 'micro') return 18;
        return 24;
    };

    function showBalloon(companyData) {
        if (currentBalloon) {
            try { map.removeChild(currentBalloon); } catch (e) { }
            currentBalloon = null;
        }
        if (!companyData || !Array.isArray(companyData.coords) || companyData.coords.length !== 2) return;

        const currentZoom = Number.isFinite(map.zoom) ? map.zoom : 0;
        const targetZoom = Math.max(currentZoom, 15);
        map.update({ location: { center: companyData.coords, zoom: targetZoom, duration: 300 } });

        const balloonTemplate = root.querySelector('template[data-map-balloon]');
        const balloonContent = balloonTemplate?.content.firstElementChild;
        const balloonDiv = balloonContent?.cloneNode(true) || document.createElement('div');
        balloonDiv.classList.add('mycompanymap-balloon');
        balloonDiv.style.setProperty('--mycompanymap-balloon-offset', getBalloonOffsetPx() + 'px');
        if (!balloonContent) {
            balloonDiv.innerHTML = '<strong data-balloon-title></strong><div data-balloon-address></div><a data-balloon-phone></a><button type="button" data-balloon-close>×</button>';
        }
        const setText = (selector, value) => {
            const el = balloonDiv.querySelector(selector);
            if (!el) return;
            el.textContent = value || '';
            el.hidden = !value;
        };
        setText('[data-balloon-title]', companyData.name);
        setText('[data-balloon-address]', companyData.company_address);
        setText('[data-balloon-phone]', companyData.company_phone);
        const phone = balloonDiv.querySelector('[data-balloon-phone]');
        if (phone && phone.tagName === 'A' && companyData.company_phone) {
            phone.href = 'tel:' + companyData.company_phone.replace(/[^0-9+]/g, '');
        }
        const close = balloonDiv.querySelector('[data-balloon-close]');
        if (close) {
            close.title = options.messages?.close || 'Close';
            close.setAttribute('aria-label', options.messages?.close || 'Close');
            close.onclick = function (e) {
                e.stopPropagation();
                if (currentBalloon) {
                    try { map.removeChild(currentBalloon); } catch (error) {}
                    currentBalloon = null;
                }
            };
        }

        const balloonMarker = new YMapMarker({ coordinates: companyData.coords, source: markerSource, zIndex: 2500 }, balloonDiv);
        map.addChild(balloonMarker);
        currentBalloon = balloonMarker;
    }

    // --- Функция для создания маркера с настройками внешнего вида из options ---
    const createMarkerElement = (feature) => {
        if (options.customMarker) {
            const pin = document.createElement('button');
            pin.type = 'button';
            pin.className = 'mycompanymap-custom-marker';
            pin.setAttribute('aria-label', feature.properties.name || 'Метка на карте');
            const icon = document.createElement('span');
            icon.className = 'mycompanymap-custom-marker__icon';
            icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
            pin.append(icon);
            if (options.markerLabels && feature.properties.name) {
                const label = document.createElement('span');
                label.className = 'mycompanymap-custom-marker__label';
                label.textContent = feature.properties.name;
                pin.append(label);
            }
            pin.addEventListener('click', () => showBalloon(feature.properties));
            return new YMapMarker({ coordinates: feature.geometry.coordinates, source: markerSource }, pin);
        }
        if (useCustomImageMarker) {
            const pin = document.createElement('button');
            pin.type = 'button';
            pin.className = 'mycompanymap-image-marker';
            pin.style.setProperty('--mycompanymap-marker-size', markerImageSize + 'px');
            if (markerTitleMode === 'hover') {
                pin.classList.add('mycompanymap-image-marker--hint-hover');
            }
            pin.setAttribute('aria-label', feature.properties.name || 'Метка на карте');
            const img = document.createElement('img');
            img.className = 'mycompanymap-image-marker__img';
            img.src = markerImageUrl;
            img.alt = '';
            img.decoding = 'async';
            img.style.width = markerImageSize + 'px';
            img.style.maxWidth = 'none';
            pin.append(img);
            if (markerTitleMode !== 'none' && feature.properties.name) {
                const label = document.createElement('span');
                label.className = 'mycompanymap-image-marker__label';
                label.textContent = feature.properties.name;
                pin.append(label);
            }
            pin.addEventListener('click', () => showBalloon(feature.properties));
            return new YMapMarker({ coordinates: feature.geometry.coordinates, source: markerSource }, pin);
        }
        const markerProps = {
            coordinates: feature.geometry.coordinates,
            source: markerSource,
            size: markerSize,
            draggable: false,
            // The v3 default marker accepts named presets or a day/night color object.
            // Passing a hex string directly throws and aborts cluster rendering.
            color: {
                day: options.icon_color || '#4DA6FF',
                night: options.icon_color || '#4DA6FF'
            },
            onClick: () => showBalloon(feature.properties)
        };
        if (markerTitleMode !== 'none' && feature.properties.name) {
            markerProps.title = feature.properties.name;
            markerProps.staticHint = markerTitleMode === 'always';
        }
        return new YMapDefaultMarker(markerProps);
    };

    // --- Кластер с зумом при клике ---
    const clusterGridSize = Math.max(20, Math.min(300, Number(options.clusterGridSize) || 100));
    const clusterSizePx = Math.max(24, Math.min(80, Number(options.clusterSize) || 40));
    const clusterColor = options.clusterColor || options.icon_color || '#0077FF';

    const createClusterElement = (coordinates, features) => {
        const clusterCount = features.length;
        const clusterDiv = document.createElement('button');
        clusterDiv.type = 'button';
        clusterDiv.className = 'mycompanymap-cluster';
        clusterDiv.style.setProperty('--mycompanymap-cluster-bg', clusterColor);
        clusterDiv.style.setProperty('--mycompanymap-cluster-size', clusterSizePx + 'px');
        clusterDiv.textContent = String(clusterCount);

        const clusterMarker = new YMapMarker({ coordinates: coordinates, source: markerSource, zIndex: 1500 }, clusterDiv);

        // --- Зум при клике на кластер ---
        clusterDiv.addEventListener('click', function (e) {
            e.stopPropagation();
            // Получаем координаты всех меток в кластере
            const clusterCoords = features.map(f => f.geometry.coordinates);
            // Если одна метка — просто центрируем и увеличиваем зум
            if (clusterCoords.length === 1) {
                map.update({ location: { center: clusterCoords[0], zoom: 16, duration: 300 } });
            } else {
                // Вычисляем границы и увеличиваем зум
                const bounds = getBounds(clusterCoords);
                if (bounds) {
                    map.update({ location: { bounds: bounds, duration: 400, easing: 'ease-in-out' } });
                }
            }
            if (currentBalloon) {
                try { map.removeChild(currentBalloon); } catch (e) {}
                currentBalloon = null;
            }
        });

        return clusterMarker;
    };

    let clusterer = null;
    let plainMarkers = [];

    const renderFeatures = (featuresList) => {
        if (enableClustering && clusterer) {
            clusterer.update({ features: featuresList });
            return;
        }
        plainMarkers.forEach(marker => {
            try { map.removeChild(marker); } catch (e) {}
        });
        plainMarkers = featuresList.map(feature => {
            const marker = createMarkerElement(feature);
            map.addChild(marker);
            return marker;
        });
    };

    if (enableClustering) {
        clusterer = new YMapClusterer({
            features: allFeatures,
            method: clusterByGrid({ gridSize: clusterGridSize }),
            marker: createMarkerElement,
            cluster: createClusterElement
        });
        map.addChild(clusterer);
    } else {
        renderFeatures(allFeatures);
    }

    root.addEventListener('click', function (e) {
        const button = e.target.closest('.center-on-map-btn');
        const card = button && button.closest('.company-card');
        if (!card || !root.contains(card)) return;
        const companyId = card.getAttribute('data-placemarkid');
        const company = options.companies.find(c => String(c.id) === String(companyId));
        const feature = allFeatures.find(f => String(f.id) === String(companyId));
        if (!feature || !feature.properties) return;
        showBalloon(feature.properties);
    });

    function showHashTarget() {
        if (!location.hash) return;
        const target = document.getElementById(location.hash.slice(1));
        if (!target || !root.contains(target) || !target.classList.contains('company-card')) return;
        const company = options.companies.find(c => String(c.id) === target.getAttribute('data-placemarkid'));
        if (company) showBalloon(company);
    }
    window.addEventListener('hashchange', showHashTarget);
    showHashTarget();

    function applyBounds(map, coordsArr) {
        if (!coordsArr || coordsArr.length === 0) {
            return;
        }
        if (coordsArr.length === 1) {
            const singleZoom = viewportMode === 'fixed' ? Math.max(defaultZoom, 15) : 15;
            map.update({ location: { center: coordsArr[0], zoom: singleZoom, duration: 300 } });
        } else {
            const bounds = getBounds(coordsArr);
            if (bounds) {
                map.update({ location: { bounds: bounds, duration: 500, easing: 'ease-in-out' } });
            } else {
                map.update({ location: { center: coordsArr[0], zoom: defaultZoom, duration: 300 }});
            }
        }
    }

    if (viewportMode === 'auto' && allCoords.length > 0 && !location.hash) {
        setTimeout(() => {
            applyBounds(map, allCoords);
        }, 100);
    }

    function filterMapFeatures(city) {
        if (currentBalloon) {
            try { map.removeChild(currentBalloon); } catch (e) { }
            currentBalloon = null;
        }
        const filteredFeatures = (!city || city === 'all')
            ? allFeatures
            : allFeatures.filter(feature => feature.properties.company_city === city);

        renderFeatures(filteredFeatures);
        return filteredFeatures.map(f => f.geometry.coordinates);
    }

    var filter = document.getElementById(options.filterId);
    if (filter) {
        filter.addEventListener('change', function () {
            var city = filter.value;
            document.querySelectorAll('#' + options.cardsContainerId + ' .company-card').forEach(function (card) {
                if (!city || city === 'all' || card.getAttribute('data-city') === city) {
                    card.style.display = '';
                } else {
                    card.style.display = 'none';
                }
            });
            const visibleCoords = filterMapFeatures(city);
            if ((!city || city === 'all') && viewportMode === 'fixed') {
                map.update({ location: { center: initialCenter, zoom: defaultZoom, duration: 400, easing: 'ease-in-out' } });
            } else {
                applyBounds(map, visibleCoords);
            }
        });
    }

    if (loading) loading.remove();
    if (mapContainer && mapContainer.parentElement.classList) {
        mapContainer.parentElement.classList.add('loaded');
    } else {
        console.warn("Map container parent or classList not found for loaded state.");
    }
    } catch (error) {
        console.error('Не удалось загрузить карту:', error);
        const placeholder = root.querySelector('.map-loading-placeholder');
        if (placeholder) { placeholder.hidden = false; placeholder.textContent = options.messages?.loadError || 'Could not load the map.'; }
    }
    }
});
