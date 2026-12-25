<?php
/**
 * @package     Joomla.Site
 * @subpackage  mod_mycompanymap
 *
 * @copyright   Copyright (C) 2025 Dharma design. All rights reserved.
 * @license     GNU General Public License version 2 or later; see LICENSE.txt
 */

namespace Joomla\Module\Mycompanymap\Site\Helper;

\defined('_JEXEC') or die;

use Joomla\CMS\Factory;
use Joomla\CMS\Language\Text;
use Joomla\CMS\Uri\Uri;
use Joomla\Registry\Registry;

/**
 * Helper class for mod_mycompanymap module
 *
 * @since  1.0.0
 */
class MycompanymapHelper
{
    /**
     * Get the list of company items.
     *
     * @param   Registry  $params  The module parameters.
     *
     * @return  array  An array of company objects.
     *
     * @since   1.0.0
     */
    public function getCompanies(Registry $params): array
    {
        $itemsData = $params->get('company_items');
        $companies = [];

        // Handle data stored as JSON string or native PHP array/object
        if (is_array($itemsData) || is_object($itemsData)) {
            $items = is_array($itemsData) ? $itemsData : (array) $itemsData;
        } elseif (is_string($itemsData) && !empty($itemsData)) {
            $items = json_decode($itemsData, true) ?: [];
        } else {
            $items = [];
        }

        $id = 1;
        foreach ($items as $item) {
            $company = (object) $item;

            // Parse coordinates: "lat,lng" -> [lng, lat] (Yandex Maps API 3.0 format)
            $coords = [];
            if (!empty($company->company_coords)) {
                $tmp = array_map('trim', explode(',', $company->company_coords));
                if (count($tmp) === 2 && is_numeric($tmp[0]) && is_numeric($tmp[1])) {
                    $lat = (float) $tmp[0];
                    $lng = (float) $tmp[1];
                    if ($lat >= -90 && $lat <= 90 && $lng >= -180 && $lng <= 180) {
                        $coords = [$lng, $lat];
                    }
                }
            }
            $company->coords = $coords;

            // Unique ID for JS and cards
            $company->id = $id++;

            // City (for filtering)
            $company->city = isset($company->company_city) ? trim($company->company_city) : '';

            // Name
            $company->name = isset($company->company_name) ? trim($company->company_name) : '';

            $companies[] = $company;
        }

        return $companies;
    }

    /**
     * Get unique cities from the company list.
     *
     * @param   array  $companies  Array of company objects.
     *
     * @return  array  An array of unique city names, sorted alphabetically.
     *
     * @since   1.0.0
     */
    public function getUniqueCities(array $companies): array
    {
        $cities = [];
        foreach ($companies as $company) {
            if (!empty($company->city)) {
                $cities[] = $company->city;
            }
        }

        $uniqueCities = array_unique($cities);
        sort($uniqueCities, SORT_LOCALE_STRING | SORT_FLAG_CASE);

        return $uniqueCities;
    }

    /**
     * Prepare data for JavaScript.
     *
     * @param   array     $companies  Array of company objects.
     * @param   Registry  $params     Module parameters.
     * @param   int       $moduleId   Module ID.
     *
     * @return  array  Data ready for JSON encoding.
     *
     * @since   1.0.0
     */
    public function getScriptOptions(array $companies, Registry $params, int $moduleId): array
    {
        // Map viewport mode, center, and zoom
        $viewportMode = (string) $params->get('map_viewport_mode', 'auto');
        if (!in_array($viewportMode, ['auto', 'fixed'], true)) {
            $viewportMode = 'auto';
        }

        $centerRaw = trim((string) $params->get('map_default_center', ''));
        $centerArr = $centerRaw !== '' ? array_map('trim', explode(',', $centerRaw)) : [];
        $hasDefaultCenter = count($centerArr) === 2
            && is_numeric($centerArr[0])
            && is_numeric($centerArr[1])
            && (float) $centerArr[0] >= -90 && (float) $centerArr[0] <= 90
            && (float) $centerArr[1] >= -180 && (float) $centerArr[1] <= 180;
        $defaultCenter = $hasDefaultCenter
            ? [(float) $centerArr[1], (float) $centerArr[0]] // lng, lat for API 3.0
            : [37.573856, 55.751574];

        $defaultZoom = max(1, min(19, (int) $params->get('map_default_zoom', 10)));

        // Icon color mapping
        $iconStyle = (string) $params->get('icon_style', 'islands#blueIcon');
        $iconColors = [
            'islands#blueIcon' => '#4DA6FF',
            'islands#redIcon' => '#FF4545',
            'islands#greenIcon' => '#42D65C',
            'islands#violetIcon' => '#BF80FF',
            'islands#darkOrangeIcon' => '#FF8C1A',
        ];
        $iconColor = $iconColors[$iconStyle] ?? '#4DA6FF';
        if ($iconStyle === 'custom') {
            $customColor = trim((string) $params->get('icon_custom_color', ''));
            if (preg_match('/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/', $customColor)) {
                $iconColor = $customColor;
            }
        }

        // Marker size, custom image, and title visibility
        $markerSize = (string) $params->get('marker_size', 'normal');
        if (!in_array($markerSize, ['normal', 'small', 'micro', 'image'], true)) {
            $markerSize = 'normal';
        }

        $markerImage = $markerSize === 'image'
            ? $this->resolveMarkerImageUrl((string) $params->get('marker_image', ''))
            : '';

        $markerImageSize = max(16, min(128, (int) $params->get('marker_image_size', 40)));

        $markerTitleMode = (string) $params->get('marker_title_mode', 'always');
        if (!in_array($markerTitleMode, ['always', 'hover', 'none'], true)) {
            $markerTitleMode = 'always';
        }

        $showCityFilter = (string) $params->get('show_city_filter', 'auto');
        if (!in_array($showCityFilter, ['auto', 'always', 'none'], true)) {
            $showCityFilter = 'auto';
        }

        // Clustering settings
        $enableClustering = (bool) $params->get('enable_clustering', 1);
        $clusterGridSize = max(20, min(300, (int) $params->get('cluster_grid_size', 100)));
        $clusterSize = max(24, min(80, (int) $params->get('cluster_size', 40)));
        $clusterColorMode = (string) $params->get('cluster_color_mode', 'match');
        $clusterColor = $iconColor;
        if ($clusterColorMode === 'custom') {
            $customClusterColor = trim((string) $params->get('cluster_color', ''));
            $clusterColor = preg_match('/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/', $customClusterColor)
                ? $customClusterColor
                : '#0077FF';
        }

        return [
            'mapId' => 'mycompanymap-map-' . $moduleId,
            'filterId' => 'mycompanymap-filter-' . $moduleId,
            'cardsContainerId' => 'mycompanymap-cards-' . $moduleId,
            'defaultCenter' => $defaultCenter,
            'hasDefaultCenter' => $hasDefaultCenter,
            'defaultZoom' => $defaultZoom,
            'viewportMode' => $viewportMode,
            'showDefaultFeatures' => (bool) $params->get('show_default_features', 1),
            'showZoomControl' => (bool) $params->get('show_zoom_control', 1),
            'showCityFilter' => $showCityFilter,
            'showCards' => (bool) $params->get('show_cards', 1),
            'enableClustering' => $enableClustering,
            'clusterGridSize' => $clusterGridSize,
            'clusterSize' => $clusterSize,
            'clusterColor' => $clusterColor,
            'companies' => $companies,
            'lang' => Factory::getLanguage()->getTag() === 'ru-RU' ? 'ru_RU' : 'en_US',
            'icon_color' => $iconColor,
            'markerSize' => $markerSize,
            'markerImage' => $markerImage,
            'markerImageSize' => $markerImageSize,
            'markerTitleMode' => $markerTitleMode,
            'messages' => ['loadError' => Text::_('MOD_MYCOMPANYMAP_MAP_ERROR'), 'close' => Text::_('MOD_MYCOMPANYMAP_CLOSE')],
        ];
    }

    /**
     * Resolve and sanitize a Joomla media field value into a safe image URL.
     *
     * @param   string  $raw  Raw media field value.
     *
     * @return  string  Safe URL or empty string.
     *
     * @since   2.1.0
     */
    private function resolveMarkerImageUrl(string $raw): string
    {
        $raw = trim($raw);
        if ($raw === '') {
            return '';
        }

        // Joomla 4/5/6 MediaField appends "#joomlaImage://local-..." metadata.
        $path = trim(explode('#', $raw, 2)[0]);
        if ($path === '' || str_starts_with($path, '//')) {
            return '';
        }

        if (preg_match('#^https?://#i', $path)) {
            return filter_var($path, FILTER_VALIDATE_URL) ? $path : '';
        }

        if (preg_match('#^[a-z][a-z0-9+.-]*:#i', $path) || str_contains($path, '..')) {
            return '';
        }

        $base = class_exists(Uri::class) ? rtrim(Uri::root(true), '/') : '';

        return $base . '/' . ltrim($path, '/');
    }
}
