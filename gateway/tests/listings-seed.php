<?php
// Immobilier, Emploi, Annonces (0.17.0): records shaped like the site's snippets. Prints the ids.
function lterm($tax, $name) { $t = term_exists($name, $tax); if (!$t) $t = wp_insert_term($name, $tax); return (int) $t['term_id']; }
function lpost($type, $title, $status, $tax, $terms, $meta) {
	$id = wp_insert_post(['post_type' => $type, 'post_status' => $status, 'post_title' => $title, 'post_content' => "<p>$title : belle offre &amp; détails.</p>"]);
	if ($tax) wp_set_object_terms($id, $terms, $tax);
	foreach ($meta as $k => $v) update_post_meta($id, $k, $v);
	return $id;
}
$secret = ['_locappci_bien_phone' => '0700000099', '_locappci_bien_whatsapp' => '2250700000099', '_locappci_annonce_phone' => '0700000099', '_locappci_annonce_email' => 'secret@example.com', '_locappci_annonce_whatsapp' => '2250700000099'];
echo json_encode([
	'villa' => lpost('bien_immobilier', 'Villa 4 pièces Riviera', 'publish', 'type_bien_immo', ['Villa'], $secret + ['_locappci_bien_type' => 'Villa', '_locappci_bien_transaction' => 'à vendre', '_locappci_bien_price' => '85000000', '_locappci_bien_city' => 'Cocody', '_locappci_bien_surface' => '250 m²']),
	'studio' => lpost('bien_immobilier', 'Studio meublé', 'publish', 'type_bien_immo', ['Studio'], $secret + ['_locappci_bien_type' => 'Studio', '_locappci_bien_transaction' => 'à louer', '_locappci_bien_price' => '150 000 / mois', '_locappci_bien_city' => 'Marcory']),
	'brouillon' => lpost('bien_immobilier', 'Terrain en attente', 'pending', 'type_bien_immo', ['Terrain'], ['_locappci_bien_city' => 'Bingerville']),
	'job' => lpost('offre_emploi', 'Commercial terrain', 'publish', null, [], ['_company_name' => 'Ivoire Distribution', '_job_type' => 'CDI', '_job_location' => 'Plateau', '_job_salary' => '250000', '_application_deadline' => '2026-12-20']),
	'job2' => lpost('offre_emploi', 'Développeur web', 'publish', null, [], ['locappci_entreprise' => 'Tech CI', 'locappci_type_contrat' => 'Stage', 'locappci_ville' => 'Yopougon']),
	'concert' => lpost('locappci_annonce', 'Concert de Noël', 'publish', 'locappci_annonce_cat', ['Événements'], $secret + ['_locappci_annonce_type' => 'Concert', '_locappci_annonce_event_date' => '2026-12-24', '_locappci_annonce_event_time' => '20h', '_locappci_annonce_city' => 'Treichville', '_locappci_annonce_location' => 'Palais de la Culture', '_locappci_annonce_organizer' => 'LOCAPPCI Events', '_locappci_annonce_price' => '5000']),
	'attente' => lpost('locappci_annonce', 'Annonce en attente', 'pending', 'locappci_annonce_cat', ['Événements'], []),
]);
