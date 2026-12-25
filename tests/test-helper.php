<?php
declare(strict_types=1);
namespace Joomla\Registry {
    class Registry {
        public function __construct(private array $values) {}
        public function get(string $key, mixed $default = null): mixed { return $this->values[$key] ?? $default; }
    }
}
namespace Joomla\CMS {
    class Factory {
        public static function getLanguage(): object {
            return new class {
                public function getTag(): string { return 'ru-RU'; }
            };
        }
    }
}
namespace Joomla\CMS\Language {
    class Text {
        public static function _(string $key): string { return $key; }
    }
}
namespace Joomla\CMS\Uri {
    class Uri {
        public static function root(bool $pathonly = false): string { return $pathonly ? '/sub' : 'https://example.test/sub/'; }
    }
}
namespace {
    define('_JEXEC', 1);
    require dirname(__DIR__) . '/src/Helper/MycompanymapHelper.php';
    $helper = new \Joomla\Module\Mycompanymap\Site\Helper\MycompanymapHelper();
    $params = new \Joomla\Registry\Registry(['company_items' => [
        ['company_name' => 'A', 'company_city' => 'X', 'company_coords' => '55.751574, 37.573856'],
        ['company_name' => 'B', 'company_city' => 'X', 'company_coords' => '59.934280,30.335099'],
        ['company_name' => 'Invalid', 'company_city' => 'Y', 'company_coords' => 'not-a-number,56'],
        ['company_name' => 'Out of range', 'company_coords' => '91,56'],
    ]]);
    $items = $helper->getCompanies($params);
    $defaultOpts = $helper->getScriptOptions($items, $params, 42);
    $customColorOpts = $helper->getScriptOptions($items, new \Joomla\Registry\Registry([
        'marker_size' => 'small',
        'icon_style' => 'custom',
        'icon_custom_color' => '#12ab34',
        'marker_title_mode' => 'hover',
        'cluster_grid_size' => 500,
        'cluster_size' => 10,
        'cluster_color_mode' => 'custom',
        'cluster_color' => '#ff00aa',
        'map_viewport_mode' => 'fixed',
        'map_default_center' => '58.0105, 56.2502',
        'map_default_zoom' => 16,
    ]), 42);
    $invalidColorOpts = $helper->getScriptOptions($items, new \Joomla\Registry\Registry([
        'marker_size' => 'bogus',
        'icon_style' => 'custom',
        'icon_custom_color' => 'red;alert(1)',
        'marker_title_mode' => 'bogus',
    ]), 42);
    $imageOpts = $helper->getScriptOptions($items, new \Joomla\Registry\Registry([
        'marker_size' => 'image',
        'marker_image' => 'images/icons/pin.svg#joomlaImage://local-images/icons/pin.svg?width=48&height=48',
        'marker_image_size' => 256,
        'marker_title_mode' => 'none',
        'show_city_filter' => 'none',
        'show_cards' => 0,
        'enable_clustering' => 0,
        'cluster_color_mode' => 'custom',
        'cluster_color' => 'bad-color',
        'map_viewport_mode' => 'fixed',
        'map_default_center' => '',
        'map_default_zoom' => 99,
        'show_zoom_control' => 0,
    ]), 42);
    $unsafeImageOpts = $helper->getScriptOptions($items, new \Joomla\Registry\Registry([
        'marker_size' => 'image',
        'marker_image' => 'javascript:alert(1)',
        'marker_image_size' => 4,
    ]), 42);
    $traversalImageOpts = $helper->getScriptOptions($items, new \Joomla\Registry\Registry([
        'marker_size' => 'image',
        'marker_image' => 'images/../../secret.png',
    ]), 42);
    $checks = [
        $items[0]->coords === [37.573856, 55.751574],
        $items[1]->coords === [30.335099, 59.93428],
        $items[2]->coords === [],
        $items[3]->coords === [],
        $helper->getUniqueCities($items) === ['X', 'Y'],
        $defaultOpts['markerSize'] === 'normal',
        $defaultOpts['icon_color'] === '#4DA6FF',
        $defaultOpts['markerTitleMode'] === 'always',
        $defaultOpts['markerImage'] === '',
        $defaultOpts['showCityFilter'] === 'auto',
        $defaultOpts['showCards'] === true,
        $defaultOpts['enableClustering'] === true,
        $defaultOpts['clusterGridSize'] === 100,
        $defaultOpts['clusterSize'] === 40,
        $defaultOpts['clusterColor'] === '#4DA6FF',
        $defaultOpts['viewportMode'] === 'auto',
        $defaultOpts['hasDefaultCenter'] === false,
        $defaultOpts['defaultZoom'] === 10,
        $defaultOpts['showZoomControl'] === true,
        $customColorOpts['markerSize'] === 'small',
        $customColorOpts['icon_color'] === '#12ab34',
        $customColorOpts['markerTitleMode'] === 'hover',
        $customColorOpts['clusterGridSize'] === 300,
        $customColorOpts['clusterSize'] === 24,
        $customColorOpts['clusterColor'] === '#ff00aa',
        $customColorOpts['viewportMode'] === 'fixed',
        $customColorOpts['hasDefaultCenter'] === true,
        $customColorOpts['defaultCenter'] === [56.2502, 58.0105],
        $customColorOpts['defaultZoom'] === 16,
        $invalidColorOpts['markerSize'] === 'normal',
        $invalidColorOpts['icon_color'] === '#4DA6FF',
        $invalidColorOpts['markerTitleMode'] === 'always',
        $imageOpts['markerSize'] === 'image',
        $imageOpts['markerImage'] === '/sub/images/icons/pin.svg',
        $imageOpts['markerImageSize'] === 128,
        $imageOpts['markerTitleMode'] === 'none',
        $imageOpts['showCityFilter'] === 'none',
        $imageOpts['showCards'] === false,
        $imageOpts['enableClustering'] === false,
        $imageOpts['clusterColor'] === '#0077FF',
        $imageOpts['viewportMode'] === 'fixed',
        $imageOpts['hasDefaultCenter'] === false,
        $imageOpts['defaultZoom'] === 19,
        $imageOpts['showZoomControl'] === false,
        $unsafeImageOpts['markerImage'] === '',
        $unsafeImageOpts['markerImageSize'] === 16,
        $traversalImageOpts['markerImage'] === '',
    ];
    if (in_array(false, $checks, true)) { fwrite(STDERR, "Helper checks failed\n"); exit(1); }
    echo "Coordinates, validation, city filter, and marker customization passed\n";
}
