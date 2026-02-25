<?php
/**
 * Database setup for AhoVNdict Flashcards.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class AhoVNdict_FC_DB {

	const TABLE_VERSION_OPTION = 'ahovndict_fc_db_version';
	const TABLE_VERSION        = '1.0';

	/**
	 * Called on plugin activation to create the custom table.
	 */
	public static function create_table() {
		global $wpdb;

		$table_name      = $wpdb->prefix . 'ahovndict_cards';
		$charset_collate = $wpdb->get_charset_collate();

		$sql = "CREATE TABLE {$table_name} (
			id           BIGINT(20) UNSIGNED NOT NULL AUTO_INCREMENT,
			user_id      BIGINT(20) UNSIGNED NOT NULL,
			front        TEXT NOT NULL,
			reading      TEXT NOT NULL DEFAULT '',
			meaning      TEXT NOT NULL DEFAULT '',
			example      TEXT NOT NULL DEFAULT '',
			box          TINYINT(1) UNSIGNED NOT NULL DEFAULT 1,
			due_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			last_review  DATETIME NULL,
			created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			KEY user_id  (user_id),
			KEY due_at   (due_at)
		) {$charset_collate};";

		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		dbDelta( $sql );

		update_option( self::TABLE_VERSION_OPTION, self::TABLE_VERSION );
	}

	/**
	 * Returns the full table name.
	 */
	public static function table() {
		global $wpdb;
		return $wpdb->prefix . 'ahovndict_cards';
	}
}
