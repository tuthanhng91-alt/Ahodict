<?php
/**
 * Frontend asset enqueueing for AhoVNdict Flashcards.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class AhoVNdict_FC_Frontend {

	public static function enqueue() {
		wp_enqueue_style(
			'ahovndict-flashcards',
			AHOVNDICT_FC_URL . 'assets/flashcards.css',
			array(),
			AHOVNDICT_FC_VERSION
		);

		wp_enqueue_script(
			'ahovndict-flashcards',
			AHOVNDICT_FC_URL . 'assets/flashcards.js',
			array(),
			AHOVNDICT_FC_VERSION,
			true
		);

		wp_localize_script(
			'ahovndict-flashcards',
			'AhoVNDictFC',
			array(
				'apiRoot'   => esc_url_raw( rest_url( 'ahovndict/v1' ) ),
				'nonce'     => wp_create_nonce( 'wp_rest' ),
				'isLoggedIn'=> is_user_logged_in(),
				'hardHours' => 6,
			)
		);
	}
}
