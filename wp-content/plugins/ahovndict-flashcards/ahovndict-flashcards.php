<?php
/**
 * Plugin Name: AhoVNdict Flashcards
 * Plugin URI:  https://github.com/tuthanhng91-alt/Ahodict
 * Description: Save Japanese vocabulary as two-sided SRS flashcards from the AhoVNdict popup.
 * Version:     1.0.0
 * Author:      AhoVNdict
 * License:     GPL-2.0+
 * Text Domain: ahovndict-flashcards
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'AHOVNDICT_FC_VERSION', '1.0.0' );
define( 'AHOVNDICT_FC_DIR', plugin_dir_path( __FILE__ ) );
define( 'AHOVNDICT_FC_URL', plugin_dir_url( __FILE__ ) );

require_once AHOVNDICT_FC_DIR . 'includes/class-db.php';
require_once AHOVNDICT_FC_DIR . 'includes/class-rest-api.php';
require_once AHOVNDICT_FC_DIR . 'includes/class-frontend.php';

register_activation_hook( __FILE__, array( 'AhoVNdict_FC_DB', 'create_table' ) );

add_action( 'rest_api_init', array( 'AhoVNdict_FC_REST_API', 'register_routes' ) );
add_action( 'wp_enqueue_scripts', array( 'AhoVNdict_FC_Frontend', 'enqueue' ) );
