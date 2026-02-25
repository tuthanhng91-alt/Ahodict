<?php
/**
 * REST API routes for AhoVNdict Flashcards.
 *
 * Routes (all under /wp-json/ahovndict/v1/):
 *   GET    /cards            – list cards for current user
 *   POST   /cards            – create a card
 *   PUT    /cards/{id}       – update a card
 *   DELETE /cards/{id}       – delete a card
 *   POST   /cards/{id}/review – record Easy or Hard review
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class AhoVNdict_FC_REST_API {

	const NAMESPACE = 'ahovndict/v1';

	public static function register_routes() {
		register_rest_route(
			self::NAMESPACE,
			'/cards',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( __CLASS__, 'get_cards' ),
					'permission_callback' => array( __CLASS__, 'is_logged_in' ),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( __CLASS__, 'create_card' ),
					'permission_callback' => array( __CLASS__, 'is_logged_in' ),
					'args'                => self::card_args(),
				),
			)
		);

		register_rest_route(
			self::NAMESPACE,
			'/cards/(?P<id>\d+)',
			array(
				array(
					'methods'             => WP_REST_Server::EDITABLE,
					'callback'            => array( __CLASS__, 'update_card' ),
					'permission_callback' => array( __CLASS__, 'owns_card' ),
					'args'                => self::card_args( false ),
				),
				array(
					'methods'             => WP_REST_Server::DELETABLE,
					'callback'            => array( __CLASS__, 'delete_card' ),
					'permission_callback' => array( __CLASS__, 'owns_card' ),
				),
			)
		);

		register_rest_route(
			self::NAMESPACE,
			'/cards/(?P<id>\d+)/review',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( __CLASS__, 'review_card' ),
				'permission_callback' => array( __CLASS__, 'owns_card' ),
				'args'                => array(
					'result' => array(
						'required'          => true,
						'type'              => 'string',
						'enum'              => array( 'easy', 'hard' ),
						'sanitize_callback' => 'sanitize_text_field',
					),
				),
			)
		);
	}

	/* ------------------------------------------------------------------ */
	/* Permission callbacks                                                 */
	/* ------------------------------------------------------------------ */

	public static function is_logged_in( $request ) {
		return is_user_logged_in();
	}

	public static function owns_card( $request ) {
		if ( ! is_user_logged_in() ) {
			return false;
		}
		global $wpdb;
		$card = $wpdb->get_row(
			$wpdb->prepare(
				'SELECT user_id FROM ' . AhoVNdict_FC_DB::table() . ' WHERE id = %d',
				(int) $request['id']
			)
		);
		return $card && (int) $card->user_id === get_current_user_id();
	}

	/* ------------------------------------------------------------------ */
	/* Handlers                                                             */
	/* ------------------------------------------------------------------ */

	public static function get_cards( $request ) {
		global $wpdb;
		$user_id = get_current_user_id();
		$rows    = $wpdb->get_results(
			$wpdb->prepare(
				'SELECT * FROM ' . AhoVNdict_FC_DB::table() . ' WHERE user_id = %d ORDER BY due_at ASC',
				$user_id
			),
			ARRAY_A
		);
		return rest_ensure_response( $rows );
	}

	public static function create_card( $request ) {
		global $wpdb;
		$user_id = get_current_user_id();

		$wpdb->insert(
			AhoVNdict_FC_DB::table(),
			array(
				'user_id'    => $user_id,
				'front'      => sanitize_text_field( $request['front'] ),
				'reading'    => sanitize_text_field( $request->get_param( 'reading' ) ?? '' ),
				'meaning'    => sanitize_textarea_field( $request->get_param( 'meaning' ) ?? '' ),
				'example'    => sanitize_textarea_field( $request->get_param( 'example' ) ?? '' ),
				'box'        => 1,
				'due_at'     => current_time( 'mysql' ),
				'last_review'=> null,
				'created_at' => current_time( 'mysql' ),
			),
			array( '%d', '%s', '%s', '%s', '%s', '%d', '%s', '%s', '%s' )
		);

		$id   = $wpdb->insert_id;
		$card = $wpdb->get_row(
			$wpdb->prepare( 'SELECT * FROM ' . AhoVNdict_FC_DB::table() . ' WHERE id = %d', $id ),
			ARRAY_A
		);

		return new WP_REST_Response( $card, 201 );
	}

	public static function update_card( $request ) {
		global $wpdb;

		$data = array();
		if ( $request->has_param( 'front' ) ) {
			$data['front'] = sanitize_text_field( $request['front'] );
		}
		if ( $request->has_param( 'reading' ) ) {
			$data['reading'] = sanitize_text_field( $request['reading'] );
		}
		if ( $request->has_param( 'meaning' ) ) {
			$data['meaning'] = sanitize_textarea_field( $request['meaning'] );
		}
		if ( $request->has_param( 'example' ) ) {
			$data['example'] = sanitize_textarea_field( $request['example'] );
		}

		if ( empty( $data ) ) {
			return new WP_Error( 'no_data', __( 'No fields to update.', 'ahovndict-flashcards' ), array( 'status' => 400 ) );
		}

		$wpdb->update(
			AhoVNdict_FC_DB::table(),
			$data,
			array( 'id' => (int) $request['id'] ),
			null,
			array( '%d' )
		);

		$card = $wpdb->get_row(
			$wpdb->prepare( 'SELECT * FROM ' . AhoVNdict_FC_DB::table() . ' WHERE id = %d', (int) $request['id'] ),
			ARRAY_A
		);

		return rest_ensure_response( $card );
	}

	public static function delete_card( $request ) {
		global $wpdb;
		$wpdb->delete(
			AhoVNdict_FC_DB::table(),
			array( 'id' => (int) $request['id'] ),
			array( '%d' )
		);
		return new WP_REST_Response( array( 'deleted' => true ), 200 );
	}

	public static function review_card( $request ) {
		global $wpdb;

		$id     = (int) $request['id'];
		$result = $request['result']; // 'easy' | 'hard'

		$card = $wpdb->get_row(
			$wpdb->prepare( 'SELECT * FROM ' . AhoVNdict_FC_DB::table() . ' WHERE id = %d', $id ),
			ARRAY_A
		);

		if ( ! $card ) {
			return new WP_Error( 'not_found', __( 'Card not found.', 'ahovndict-flashcards' ), array( 'status' => 404 ) );
		}

		// SRS intervals in days per box level (index = box 1-5).
		$intervals = array( 1, 3, 7, 14, 30 );

		if ( 'easy' === $result ) {
			$box  = min( 5, (int) $card['box'] + 1 );
			$days = $intervals[ $box - 1 ];
			$due  = date( 'Y-m-d H:i:s', strtotime( "+{$days} days" ) );
		} else {
			// Hard: back to box 1, due in 6 hours.
			$box = 1;
			$due = date( 'Y-m-d H:i:s', strtotime( '+6 hours' ) );
		}

		$wpdb->update(
			AhoVNdict_FC_DB::table(),
			array(
				'box'         => $box,
				'due_at'      => $due,
				'last_review' => current_time( 'mysql' ),
			),
			array( 'id' => $id ),
			array( '%d', '%s', '%s' ),
			array( '%d' )
		);

		$updated = $wpdb->get_row(
			$wpdb->prepare( 'SELECT * FROM ' . AhoVNdict_FC_DB::table() . ' WHERE id = %d', $id ),
			ARRAY_A
		);

		return rest_ensure_response( $updated );
	}

	/* ------------------------------------------------------------------ */
	/* Helpers                                                              */
	/* ------------------------------------------------------------------ */

	private static function card_args( $front_required = true ) {
		return array(
			'front'   => array(
				'required'          => $front_required,
				'type'              => 'string',
				'sanitize_callback' => 'sanitize_text_field',
			),
			'reading' => array(
				'required'          => false,
				'type'              => 'string',
				'sanitize_callback' => 'sanitize_text_field',
			),
			'meaning' => array(
				'required'          => false,
				'type'              => 'string',
				'sanitize_callback' => 'sanitize_textarea_field',
			),
			'example' => array(
				'required'          => false,
				'type'              => 'string',
				'sanitize_callback' => 'sanitize_textarea_field',
			),
		);
	}
}
