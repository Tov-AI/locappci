<?php
// Services universe (0.15.0): records shaped like the site's « CPT Services officiel CORE V2 » snippet.
// Prints the ids as JSON. Run after reset.sh: wp eval-file services-seed.php
function scat($name, $slug) { $t = term_exists($slug, 'locappci_service_cat'); if (!$t) $t = wp_insert_term($name, 'locappci_service_cat', ['slug' => $slug]); return (int) $t['term_id']; }
function prestataire($login, $name) {
	$id = username_exists($login) ?: wp_create_user($login, wp_generate_password(), "$login@example.com");
	wp_update_user(['ID' => $id, 'display_name' => $name]);
	return $id;
}
function service($author, $title, $status, $cats, $meta) {
	$id = wp_insert_post(['post_type' => 'locappci_service', 'post_status' => $status, 'post_title' => $title, 'post_author' => $author,
		'post_content' => "<p>$title : réparations &amp; installations.</p><p>Devis <strong>gratuit</strong>.</p>"]);
	wp_set_object_terms($id, $cats, 'locappci_service_cat');
	foreach ($meta as $k => $v) update_post_meta($id, "_locappci_service_$k", $v);
	return $id;
}
scat('Plomberie', 'plomberie'); scat('Électricité', 'electricite'); scat('Nettoyage', 'nettoyage'); scat('Mécanique', 'mecanique');
$kouassi = prestataire('kouassi', 'Kouassi Plomberie'); $yao = prestataire('yao', 'Yao Élec');
$secret = ['phone' => '+225 0700000077', 'whatsapp' => '2250700000077', 'email' => 'secret@example.com'];
$ids = [
	'plombier' => service($kouassi, 'Plombier professionnel', 'publish', ['plomberie'], $secret + ['city' => 'Cocody, Riviera 2', 'zone' => 'Abidjan et environs', 'price' => 'Prix à discuter', 'availability' => 'Lundi au samedi', 'status' => 'active']),
	'debouchage' => service($kouassi, 'Débouchage canalisations', 'publish', ['plomberie'], $secret + ['city' => 'Yopougon', 'price' => 'À partir de 10 000 FCFA']),
	'elec' => service($yao, 'Électricien bâtiment', 'publish', ['electricite', 'plomberie'], $secret + ['city' => 'San-Pedro']),
	'attente' => service($yao, 'Service en attente', 'pending', ['nettoyage'], $secret + ['city' => 'Cocody']),
	'suspendu' => service($yao, 'Service suspendu', 'publish', ['nettoyage'], $secret + ['city' => 'Cocody', 'status' => 'paused']),
	'verifier' => service($yao, 'Nettoyage à vérifier', 'publish', ['nettoyage'], $secret + ['city' => 'Marcory', 'status' => 'pending_review']),
];
echo json_encode($ids);
