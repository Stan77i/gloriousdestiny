export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      abonnements_push: {
        Row: {
          auth: string
          consentement_at: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          revoque_at: string | null
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          consentement_at?: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          revoque_at?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          consentement_at?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          revoque_at?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      adresses_clientes: {
        Row: {
          adresse: string | null
          cliente_id: string
          created_at: string
          id: string
          point_de_repere: string
          quartier: string
          telephone_alternatif: string | null
          ville_id: number
        }
        ComputedFields: never
        Insert: {
          adresse?: string | null
          cliente_id: string
          created_at?: string
          id?: string
          point_de_repere: string
          quartier: string
          telephone_alternatif?: string | null
          ville_id: number
        }
        Update: {
          adresse?: string | null
          cliente_id?: string
          created_at?: string
          id?: string
          point_de_repere?: string
          quartier?: string
          telephone_alternatif?: string | null
          ville_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "adresses_clientes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adresses_clientes_ville_id_fkey"
            columns: ["ville_id"]
            isOneToOne: false
            referencedRelation: "villes"
            referencedColumns: ["id"]
          },
        ]
      }
      alertes_retour_stock: {
        Row: {
          annulee_at: string | null
          consentement_at: string
          created_at: string
          id: string
          nom: string
          prevenue_at: string | null
          telephone: string
          variante_id: string
        }
        ComputedFields: never
        Insert: {
          annulee_at?: string | null
          consentement_at: string
          created_at?: string
          id?: string
          nom: string
          prevenue_at?: string | null
          telephone: string
          variante_id: string
        }
        Update: {
          annulee_at?: string | null
          consentement_at?: string
          created_at?: string
          id?: string
          nom?: string
          prevenue_at?: string | null
          telephone?: string
          variante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alertes_retour_stock_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alertes_retour_stock_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          apres: Json | null
          auteur_id: string | null
          avant: Json | null
          created_at: string
          entite: string
          entite_id: string | null
          id: number
          module: string | null
          origine: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          apres?: Json | null
          auteur_id?: string | null
          avant?: Json | null
          created_at?: string
          entite: string
          entite_id?: string | null
          id?: never
          module?: string | null
          origine?: string | null
        }
        Update: {
          action?: string
          apres?: Json | null
          auteur_id?: string | null
          avant?: Json | null
          created_at?: string
          entite?: string
          entite_id?: string | null
          id?: never
          module?: string | null
          origine?: string | null
        }
        Relationships: []
      }
      blocages_agenda: {
        Row: {
          created_at: string
          cree_par: string | null
          debut: string
          fin: string
          id: string
          motif: string
          retire_at: string | null
          retire_par: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cree_par?: string | null
          debut: string
          fin: string
          id?: string
          motif: string
          retire_at?: string | null
          retire_par?: string | null
        }
        Update: {
          created_at?: string
          cree_par?: string | null
          debut?: string
          fin?: string
          id?: string
          motif?: string
          retire_at?: string | null
          retire_par?: string | null
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          id: string
          nom: string
          ordre: number
          publiee: boolean
          slug: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nom: string
          ordre?: number
          publiee?: boolean
          slug: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          nom?: string
          ordre?: number
          publiee?: boolean
          slug?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      categories_depenses: {
        Row: {
          actif: boolean
          code: string
          created_at: string
          libelle: string
          ordre: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          code: string
          created_at?: string
          libelle: string
          ordre?: number
          updated_at?: string
        }
        Update: {
          actif?: boolean
          code?: string
          created_at?: string
          libelle?: string
          ordre?: number
          updated_at?: string
        }
        Relationships: []
      }
      clientes: {
        Row: {
          auth_user_id: string | null
          created_at: string
          email: string | null
          fusionnee_dans: string | null
          id: string
          nom: string
          notes_internes: string | null
          telephone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id?: string | null
          created_at?: string
          email?: string | null
          fusionnee_dans?: string | null
          id?: string
          nom: string
          notes_internes?: string | null
          telephone: string
          updated_at?: string
        }
        Update: {
          auth_user_id?: string | null
          created_at?: string
          email?: string | null
          fusionnee_dans?: string | null
          id?: string
          nom?: string
          notes_internes?: string | null
          telephone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clientes_fusionnee_dans_fkey"
            columns: ["fusionnee_dans"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      commande_historique: {
        Row: {
          auteur_id: string | null
          commande_id: string
          created_at: string
          evenement: string
          id: number
          motif: string | null
          statut_apres: string
          statut_avant: string | null
        }
        ComputedFields: never
        Insert: {
          auteur_id?: string | null
          commande_id: string
          created_at?: string
          evenement: string
          id?: never
          motif?: string | null
          statut_apres: string
          statut_avant?: string | null
        }
        Update: {
          auteur_id?: string | null
          commande_id?: string
          created_at?: string
          evenement?: string
          id?: never
          motif?: string | null
          statut_apres?: string
          statut_avant?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commande_historique_commande_id_fkey"
            columns: ["commande_id"]
            isOneToOne: false
            referencedRelation: "commandes"
            referencedColumns: ["id"]
          },
        ]
      }
      commande_lignes: {
        Row: {
          commande_id: string
          id: string
          nom_snapshot: string
          prix_unitaire_snapshot_fcfa: number
          quantite: number
          quantite_retournee: number
          total_ligne_fcfa: number
          variante_id: string
        }
        ComputedFields: never
        Insert: {
          commande_id: string
          id?: string
          nom_snapshot: string
          prix_unitaire_snapshot_fcfa: number
          quantite: number
          quantite_retournee?: number
          total_ligne_fcfa: number
          variante_id: string
        }
        Update: {
          commande_id?: string
          id?: string
          nom_snapshot?: string
          prix_unitaire_snapshot_fcfa?: number
          quantite?: number
          quantite_retournee?: number
          total_ligne_fcfa?: number
          variante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commande_lignes_commande_id_fkey"
            columns: ["commande_id"]
            isOneToOne: false
            referencedRelation: "commandes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commande_lignes_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commande_lignes_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      commande_lignes_couts: {
        Row: {
          cout_unitaire_fige_fcfa: number
          created_at: string
          estime: boolean
          ligne_id: string
        }
        ComputedFields: never
        Insert: {
          cout_unitaire_fige_fcfa: number
          created_at?: string
          estime?: boolean
          ligne_id: string
        }
        Update: {
          cout_unitaire_fige_fcfa?: number
          created_at?: string
          estime?: boolean
          ligne_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commande_lignes_couts_ligne_id_fkey"
            columns: ["ligne_id"]
            isOneToOne: true
            referencedRelation: "commande_lignes"
            referencedColumns: ["id"]
          },
        ]
      }
      commande_retours: {
        Row: {
          auteur_id: string | null
          commande_id: string
          commande_ligne_id: string
          created_at: string
          id: string
          montant_fcfa: number
          quantite: number
        }
        ComputedFields: never
        Insert: {
          auteur_id?: string | null
          commande_id: string
          commande_ligne_id: string
          created_at?: string
          id?: string
          montant_fcfa: number
          quantite: number
        }
        Update: {
          auteur_id?: string | null
          commande_id?: string
          commande_ligne_id?: string
          created_at?: string
          id?: string
          montant_fcfa?: number
          quantite?: number
        }
        Relationships: [
          {
            foreignKeyName: "commande_retours_commande_id_fkey"
            columns: ["commande_id"]
            isOneToOne: false
            referencedRelation: "commandes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commande_retours_commande_ligne_id_fkey"
            columns: ["commande_ligne_id"]
            isOneToOne: false
            referencedRelation: "commande_lignes"
            referencedColumns: ["id"]
          },
        ]
      }
      commandes: {
        Row: {
          annulee_at: string | null
          canal: string
          cle_idempotence: string
          cliente_id: string
          confirmee_at: string | null
          created_at: string
          devise: string
          encaisse_par: string | null
          frais_livraison_fcfa: number
          id: string
          message_whatsapp_genere_at: string | null
          message_whatsapp_ouvert_at: string | null
          mode_paiement: string | null
          montant_encaisse_fcfa: number | null
          motif_annulation: string | null
          notes_internes: string | null
          paye_at: string | null
          reference: string
          reference_paiement: string | null
          reservation_expire_at: string | null
          sous_total_fcfa: number
          statut: string
          statut_paiement: string
          total_fcfa: number
          updated_at: string
          ville_id: number
        }
        ComputedFields: never
        Insert: {
          annulee_at?: string | null
          canal?: string
          cle_idempotence: string
          cliente_id: string
          confirmee_at?: string | null
          created_at?: string
          devise: string
          encaisse_par?: string | null
          frais_livraison_fcfa?: number
          id?: string
          message_whatsapp_genere_at?: string | null
          message_whatsapp_ouvert_at?: string | null
          mode_paiement?: string | null
          montant_encaisse_fcfa?: number | null
          motif_annulation?: string | null
          notes_internes?: string | null
          paye_at?: string | null
          reference: string
          reference_paiement?: string | null
          reservation_expire_at?: string | null
          sous_total_fcfa: number
          statut?: string
          statut_paiement?: string
          total_fcfa: number
          updated_at?: string
          ville_id: number
        }
        Update: {
          annulee_at?: string | null
          canal?: string
          cle_idempotence?: string
          cliente_id?: string
          confirmee_at?: string | null
          created_at?: string
          devise?: string
          encaisse_par?: string | null
          frais_livraison_fcfa?: number
          id?: string
          message_whatsapp_genere_at?: string | null
          message_whatsapp_ouvert_at?: string | null
          mode_paiement?: string | null
          montant_encaisse_fcfa?: number | null
          motif_annulation?: string | null
          notes_internes?: string | null
          paye_at?: string | null
          reference?: string
          reference_paiement?: string | null
          reservation_expire_at?: string | null
          sous_total_fcfa?: number
          statut?: string
          statut_paiement?: string
          total_fcfa?: number
          updated_at?: string
          ville_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "commandes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commandes_mode_paiement_fk"
            columns: ["mode_paiement"]
            isOneToOne: false
            referencedRelation: "modes_paiement"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "commandes_ville_id_fkey"
            columns: ["ville_id"]
            isOneToOne: false
            referencedRelation: "villes"
            referencedColumns: ["id"]
          },
        ]
      }
      contenus: {
        Row: {
          auteur: string | null
          consentement_cliente: boolean
          created_at: string
          cree_par: string | null
          fichier: string | null
          fichier_avant: string | null
          id: string
          mis_en_avant: boolean
          ordre: number
          produit_id: string | null
          publie_at: string | null
          service_id: string | null
          statut: string
          texte: string | null
          texte_alternatif: string | null
          titre: string
          type: string
          type_fichier: string | null
          updated_at: string
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          auteur?: string | null
          consentement_cliente?: boolean
          created_at?: string
          cree_par?: string | null
          fichier?: string | null
          fichier_avant?: string | null
          id?: string
          mis_en_avant?: boolean
          ordre?: number
          produit_id?: string | null
          publie_at?: string | null
          service_id?: string | null
          statut?: string
          texte?: string | null
          texte_alternatif?: string | null
          titre: string
          type: string
          type_fichier?: string | null
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          auteur?: string | null
          consentement_cliente?: boolean
          created_at?: string
          cree_par?: string | null
          fichier?: string | null
          fichier_avant?: string | null
          id?: string
          mis_en_avant?: boolean
          ordre?: number
          produit_id?: string | null
          publie_at?: string | null
          service_id?: string | null
          statut?: string
          texte?: string | null
          texte_alternatif?: string | null
          titre?: string
          type?: string
          type_fichier?: string | null
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contenus_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "produits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contenus_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["produit_id"]
          },
          {
            foreignKeyName: "contenus_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      couts_historique: {
        Row: {
          ancien_cout_fcfa: number | null
          auteur_id: string | null
          cle_idempotence: string | null
          cout_entree_fcfa: number | null
          created_at: string
          id: number
          motif: string | null
          nouveau_cout_fcfa: number
          origine: string
          quantite_avant: number
          quantite_entree: number
          reference_id: string | null
          variante_id: string
        }
        ComputedFields: never
        Insert: {
          ancien_cout_fcfa?: number | null
          auteur_id?: string | null
          cle_idempotence?: string | null
          cout_entree_fcfa?: number | null
          created_at?: string
          id?: never
          motif?: string | null
          nouveau_cout_fcfa: number
          origine: string
          quantite_avant: number
          quantite_entree: number
          reference_id?: string | null
          variante_id: string
        }
        Update: {
          ancien_cout_fcfa?: number | null
          auteur_id?: string | null
          cle_idempotence?: string | null
          cout_entree_fcfa?: number | null
          created_at?: string
          id?: never
          motif?: string | null
          nouveau_cout_fcfa?: number
          origine?: string
          quantite_avant?: number
          quantite_entree?: number
          reference_id?: string | null
          variante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "couts_historique_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "couts_historique_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      couts_variantes: {
        Row: {
          cout_moyen_fcfa: number | null
          estime: boolean
          maj_at: string
          quantite_sans_cout: number
          variante_id: string
        }
        ComputedFields: never
        Insert: {
          cout_moyen_fcfa?: number | null
          estime?: boolean
          maj_at?: string
          quantite_sans_cout?: number
          variante_id: string
        }
        Update: {
          cout_moyen_fcfa?: number | null
          estime?: boolean
          maj_at?: string
          quantite_sans_cout?: number
          variante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "couts_variantes_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: true
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "couts_variantes_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: true
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      demandes_prestations: {
        Row: {
          cle_idempotence: string
          created_at: string
          date_souhaitee: string
          heure_souhaitee: string
          id: string
          nom_cliente: string
          nom_prestation: string
          precision: string | null
          prix_fcfa: number
          reference: string
          service_id: string
          statut: string
          telephone: string
          traitee_at: string | null
          traitee_par: string | null
        }
        ComputedFields: never
        Insert: {
          cle_idempotence: string
          created_at?: string
          date_souhaitee: string
          heure_souhaitee: string
          id?: string
          nom_cliente: string
          nom_prestation: string
          precision?: string | null
          prix_fcfa: number
          reference: string
          service_id: string
          statut?: string
          telephone: string
          traitee_at?: string | null
          traitee_par?: string | null
        }
        Update: {
          cle_idempotence?: string
          created_at?: string
          date_souhaitee?: string
          heure_souhaitee?: string
          id?: string
          nom_cliente?: string
          nom_prestation?: string
          precision?: string | null
          prix_fcfa?: number
          reference?: string
          service_id?: string
          statut?: string
          telephone?: string
          traitee_at?: string | null
          traitee_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "demandes_prestations_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      depenses: {
        Row: {
          annulee_at: string | null
          annulee_par: string | null
          auteur_id: string | null
          categorie: string
          cle_annulation: string | null
          cle_idempotence: string
          created_at: string
          date_depense: string
          description: string | null
          id: string
          justificatif_chemin: string | null
          mode: string
          montant_fcfa: number
          motif_annulation: string | null
          statut: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          annulee_at?: string | null
          annulee_par?: string | null
          auteur_id?: string | null
          categorie: string
          cle_annulation?: string | null
          cle_idempotence: string
          created_at?: string
          date_depense: string
          description?: string | null
          id?: string
          justificatif_chemin?: string | null
          mode: string
          montant_fcfa: number
          motif_annulation?: string | null
          statut?: string
          updated_at?: string
        }
        Update: {
          annulee_at?: string | null
          annulee_par?: string | null
          auteur_id?: string | null
          categorie?: string
          cle_annulation?: string | null
          cle_idempotence?: string
          created_at?: string
          date_depense?: string
          description?: string | null
          id?: string
          justificatif_chemin?: string | null
          mode?: string
          montant_fcfa?: number
          motif_annulation?: string | null
          statut?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "depenses_categorie_fkey"
            columns: ["categorie"]
            isOneToOne: false
            referencedRelation: "categories_depenses"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "depenses_mode_fkey"
            columns: ["mode"]
            isOneToOne: false
            referencedRelation: "modes_paiement"
            referencedColumns: ["code"]
          },
        ]
      }
      deverrouillages_stock: {
        Row: {
          auteur_id: string | null
          created_at: string
          id: number
          motif: string
          variante_id: string
        }
        ComputedFields: never
        Insert: {
          auteur_id?: string | null
          created_at?: string
          id?: never
          motif: string
          variante_id: string
        }
        Update: {
          auteur_id?: string | null
          created_at?: string
          id?: never
          motif?: string
          variante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deverrouillages_stock_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deverrouillages_stock_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      disponibilites_services: {
        Row: {
          actif: boolean
          heure_debut: string
          heure_fin: string
          id: string
          jour_semaine: number
          pas_minutes: number
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          heure_debut: string
          heure_fin: string
          id?: string
          jour_semaine: number
          pas_minutes?: number
        }
        Update: {
          actif?: boolean
          heure_debut?: string
          heure_fin?: string
          id?: string
          jour_semaine?: number
          pas_minutes?: number
        }
        Relationships: []
      }
      emplacements: {
        Row: {
          actif: boolean
          code: string
          id: number
          nom: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          code: string
          id?: never
          nom: string
        }
        Update: {
          actif?: boolean
          code?: string
          id?: never
          nom?: string
        }
        Relationships: []
      }
      exceptions_disponibilite: {
        Row: {
          date: string
          ferme: boolean
          heure_debut: string | null
          heure_fin: string | null
          id: string
          motif: string | null
        }
        ComputedFields: never
        Insert: {
          date: string
          ferme?: boolean
          heure_debut?: string | null
          heure_fin?: string | null
          id?: string
          motif?: string | null
        }
        Update: {
          date?: string
          ferme?: boolean
          heure_debut?: string | null
          heure_fin?: string | null
          id?: string
          motif?: string | null
        }
        Relationships: []
      }
      fournisseurs: {
        Row: {
          archive_at: string | null
          created_at: string
          id: string
          nom: string
          notes: string | null
          telephone: string | null
          updated_at: string
          ville: string | null
        }
        ComputedFields: never
        Insert: {
          archive_at?: string | null
          created_at?: string
          id?: string
          nom: string
          notes?: string | null
          telephone?: string | null
          updated_at?: string
          ville?: string | null
        }
        Update: {
          archive_at?: string | null
          created_at?: string
          id?: string
          nom?: string
          notes?: string | null
          telephone?: string | null
          updated_at?: string
          ville?: string | null
        }
        Relationships: []
      }
      images_produits: {
        Row: {
          chemin_storage: string
          created_at: string
          id: string
          position: number
          produit_id: string
          texte_alternatif: string
          variante_id: string | null
        }
        ComputedFields: never
        Insert: {
          chemin_storage: string
          created_at?: string
          id?: string
          position?: number
          produit_id: string
          texte_alternatif: string
          variante_id?: string | null
        }
        Update: {
          chemin_storage?: string
          created_at?: string
          id?: string
          position?: number
          produit_id?: string
          texte_alternatif?: string
          variante_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "images_produits_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "produits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "images_produits_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["produit_id"]
          },
          {
            foreignKeyName: "images_produits_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "images_produits_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      inventaire_ouverture: {
        Row: {
          cle_idempotence: string
          cloture_at: string | null
          cloture_par: string | null
          id: number
          motif_reouverture: string | null
          ouvert_at: string
          ouvert_par: string | null
          reouvert_at: string | null
          reouvert_par: string | null
          reouvertures: number
          statut: string
          unites_provisoires: number
          variantes: number
        }
        ComputedFields: never
        Insert: {
          cle_idempotence: string
          cloture_at?: string | null
          cloture_par?: string | null
          id?: number
          motif_reouverture?: string | null
          ouvert_at?: string
          ouvert_par?: string | null
          reouvert_at?: string | null
          reouvert_par?: string | null
          reouvertures?: number
          statut?: string
          unites_provisoires: number
          variantes: number
        }
        Update: {
          cle_idempotence?: string
          cloture_at?: string | null
          cloture_par?: string | null
          id?: number
          motif_reouverture?: string | null
          ouvert_at?: string
          ouvert_par?: string | null
          reouvert_at?: string | null
          reouvert_par?: string | null
          reouvertures?: number
          statut?: string
          unites_provisoires?: number
          variantes?: number
        }
        Relationships: []
      }
      inventaire_ouverture_lignes: {
        Row: {
          compte_at: string | null
          compte_par: string | null
          created_at: string
          dernier_mouvement_id: number | null
          id: number
          mouvement_remise_zero: number | null
          quantite_comptee: number | null
          statut: string
          stock_provisoire: number
          variante_id: string
        }
        ComputedFields: never
        Insert: {
          compte_at?: string | null
          compte_par?: string | null
          created_at?: string
          dernier_mouvement_id?: number | null
          id?: never
          mouvement_remise_zero?: number | null
          quantite_comptee?: number | null
          statut?: never
          stock_provisoire: number
          variante_id: string
        }
        Update: {
          compte_at?: string | null
          compte_par?: string | null
          created_at?: string
          dernier_mouvement_id?: number | null
          id?: never
          mouvement_remise_zero?: number | null
          quantite_comptee?: number | null
          statut?: never
          stock_provisoire?: number
          variante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventaire_ouverture_lignes_mouvement_remise_zero_fkey"
            columns: ["mouvement_remise_zero"]
            isOneToOne: false
            referencedRelation: "mouvements_stock"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventaire_ouverture_lignes_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: true
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventaire_ouverture_lignes_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: true
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      inventaire_ouverture_saisies: {
        Row: {
          auteur_id: string | null
          cle_idempotence: string
          cout_saisi: boolean
          created_at: string
          id: number
          mouvement_id: number | null
          physique_avant: number
          quantite_comptee: number
          variante_id: string
        }
        ComputedFields: never
        Insert: {
          auteur_id?: string | null
          cle_idempotence: string
          cout_saisi?: boolean
          created_at?: string
          id?: never
          mouvement_id?: number | null
          physique_avant: number
          quantite_comptee: number
          variante_id: string
        }
        Update: {
          auteur_id?: string | null
          cle_idempotence?: string
          cout_saisi?: boolean
          created_at?: string
          id?: never
          mouvement_id?: number | null
          physique_avant?: number
          quantite_comptee?: number
          variante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventaire_ouverture_saisies_mouvement_id_fkey"
            columns: ["mouvement_id"]
            isOneToOne: false
            referencedRelation: "mouvements_stock"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventaire_ouverture_saisies_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventaire_ouverture_saisies_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      livraisons: {
        Row: {
          adresse: string | null
          commande_id: string
          created_at: string
          expediee_at: string | null
          id: string
          livree_at: string | null
          motif_echec: string | null
          point_de_repere: string
          quartier: string
          statut: string
          telephone: string
          updated_at: string
          ville_id: number
        }
        ComputedFields: never
        Insert: {
          adresse?: string | null
          commande_id: string
          created_at?: string
          expediee_at?: string | null
          id?: string
          livree_at?: string | null
          motif_echec?: string | null
          point_de_repere: string
          quartier: string
          statut?: string
          telephone: string
          updated_at?: string
          ville_id: number
        }
        Update: {
          adresse?: string | null
          commande_id?: string
          created_at?: string
          expediee_at?: string | null
          id?: string
          livree_at?: string | null
          motif_echec?: string | null
          point_de_repere?: string
          quartier?: string
          statut?: string
          telephone?: string
          updated_at?: string
          ville_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "livraisons_commande_id_fkey"
            columns: ["commande_id"]
            isOneToOne: false
            referencedRelation: "commandes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "livraisons_ville_id_fkey"
            columns: ["ville_id"]
            isOneToOne: false
            referencedRelation: "villes"
            referencedColumns: ["id"]
          },
        ]
      }
      modes_paiement: {
        Row: {
          actif: boolean
          code: string
          created_at: string
          exige_reference: boolean
          libelle: string
          ordre: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          code: string
          created_at?: string
          exige_reference?: boolean
          libelle: string
          ordre?: number
          updated_at?: string
        }
        Update: {
          actif?: boolean
          code?: string
          created_at?: string
          exige_reference?: boolean
          libelle?: string
          ordre?: number
          updated_at?: string
        }
        Relationships: []
      }
      mouvements_couts: {
        Row: {
          cout_unitaire_fcfa: number
          mouvement_id: number
        }
        ComputedFields: never
        Insert: {
          cout_unitaire_fcfa: number
          mouvement_id: number
        }
        Update: {
          cout_unitaire_fcfa?: number
          mouvement_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "mouvements_couts_mouvement_id_fkey"
            columns: ["mouvement_id"]
            isOneToOne: true
            referencedRelation: "mouvements_stock"
            referencedColumns: ["id"]
          },
        ]
      }
      mouvements_sans_cout: {
        Row: {
          mouvement_id: number
          quantite: number
        }
        ComputedFields: never
        Insert: {
          mouvement_id: number
          quantite: number
        }
        Update: {
          mouvement_id?: number
          quantite?: number
        }
        Relationships: [
          {
            foreignKeyName: "mouvements_sans_cout_mouvement_id_fkey"
            columns: ["mouvement_id"]
            isOneToOne: true
            referencedRelation: "mouvements_stock"
            referencedColumns: ["id"]
          },
        ]
      }
      mouvements_stock: {
        Row: {
          auteur_id: string | null
          cle_idempotence: string | null
          created_at: string
          delta_physique: number
          delta_reserve: number
          emplacement_id: number
          id: number
          motif: string | null
          physique_apres: number | null
          physique_avant: number | null
          reference_id: string | null
          reference_type: string | null
          type: string
          variante_id: string
        }
        ComputedFields: never
        Insert: {
          auteur_id?: string | null
          cle_idempotence?: string | null
          created_at?: string
          delta_physique: number
          delta_reserve: number
          emplacement_id: number
          id?: never
          motif?: string | null
          physique_apres?: number | null
          physique_avant?: number | null
          reference_id?: string | null
          reference_type?: string | null
          type: string
          variante_id: string
        }
        Update: {
          auteur_id?: string | null
          cle_idempotence?: string | null
          created_at?: string
          delta_physique?: number
          delta_reserve?: number
          emplacement_id?: number
          id?: never
          motif?: string | null
          physique_apres?: number | null
          physique_avant?: number | null
          reference_id?: string | null
          reference_type?: string | null
          type?: string
          variante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mouvements_stock_emplacement_id_fkey"
            columns: ["emplacement_id"]
            isOneToOne: false
            referencedRelation: "emplacements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mouvements_stock_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mouvements_stock_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      notifications: {
        Row: {
          cle_dedup: string
          corps: string
          created_at: string
          donnees: NonNullable<Json>
          id: number
          lien: string | null
          role_cible: string | null
          titre: string
          type: string
        }
        ComputedFields: never
        Insert: {
          cle_dedup: string
          corps: string
          created_at?: string
          donnees?: NonNullable<Json>
          id?: never
          lien?: string | null
          role_cible?: string | null
          titre: string
          type: string
        }
        Update: {
          cle_dedup?: string
          corps?: string
          created_at?: string
          donnees?: NonNullable<Json>
          id?: never
          lien?: string | null
          role_cible?: string | null
          titre?: string
          type?: string
        }
        Relationships: []
      }
      notifications_lues: {
        Row: {
          lu_at: string
          notification_id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          lu_at?: string
          notification_id: number
          user_id: string
        }
        Update: {
          lu_at?: string
          notification_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_lues_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs_lues: {
        Row: {
          evenement_id: string
          lu_at: string
          source: string
          user_id: string
        }
        Insert: {
          evenement_id: string
          lu_at?: string
          source: string
          user_id: string
        }
        Update: {
          evenement_id?: string
          lu_at?: string
          source?: string
          user_id?: string
        }
        Relationships: []
      }
      paiements: {
        Row: {
          annule_at: string | null
          annule_par: string | null
          auteur_id: string | null
          cle_annulation: string | null
          cle_idempotence: string
          commande_id: string | null
          created_at: string
          id: string
          mode: string
          montant_fcfa: number
          motif_annulation: string | null
          origine: string
          recu_at: string
          reference: string | null
          sens: string
          statut: string
          vente_id: string | null
        }
        ComputedFields: never
        Insert: {
          annule_at?: string | null
          annule_par?: string | null
          auteur_id?: string | null
          cle_annulation?: string | null
          cle_idempotence: string
          commande_id?: string | null
          created_at?: string
          id?: string
          mode: string
          montant_fcfa: number
          motif_annulation?: string | null
          origine?: string
          recu_at?: string
          reference?: string | null
          sens?: string
          statut?: string
          vente_id?: string | null
        }
        Update: {
          annule_at?: string | null
          annule_par?: string | null
          auteur_id?: string | null
          cle_annulation?: string | null
          cle_idempotence?: string
          commande_id?: string | null
          created_at?: string
          id?: string
          mode?: string
          montant_fcfa?: number
          motif_annulation?: string | null
          origine?: string
          recu_at?: string
          reference?: string | null
          sens?: string
          statut?: string
          vente_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "paiements_commande_id_fkey"
            columns: ["commande_id"]
            isOneToOne: false
            referencedRelation: "commandes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paiements_mode_fkey"
            columns: ["mode"]
            isOneToOne: false
            referencedRelation: "modes_paiement"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "paiements_vente_id_fkey"
            columns: ["vente_id"]
            isOneToOne: false
            referencedRelation: "ventes"
            referencedColumns: ["id"]
          },
        ]
      }
      parametres: {
        Row: {
          cle: string
          modifie_par: string | null
          public: boolean
          updated_at: string
          valeur: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cle: string
          modifie_par?: string | null
          public?: boolean
          updated_at?: string
          valeur: NonNullable<Json>
        }
        Update: {
          cle?: string
          modifie_par?: string | null
          public?: boolean
          updated_at?: string
          valeur?: NonNullable<Json>
        }
        Relationships: []
      }
      pays: {
        Row: {
          actif: boolean
          chiffres_max: number
          chiffres_min: number
          code: string
          indicatif: string
          nom: string
          ordre: number
          zero_initial_retire: boolean
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          chiffres_max: number
          chiffres_min: number
          code: string
          indicatif: string
          nom: string
          ordre?: number
          zero_initial_retire?: boolean
        }
        Update: {
          actif?: boolean
          chiffres_max?: number
          chiffres_min?: number
          code?: string
          indicatif?: string
          nom?: string
          ordre?: number
          zero_initial_retire?: boolean
        }
        Relationships: []
      }
      preferences_notifications: {
        Row: {
          heures_calmes_debut: string | null
          heures_calmes_fin: string | null
          push_actif: boolean
          types_coupes: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          heures_calmes_debut?: string | null
          heures_calmes_fin?: string | null
          push_actif?: boolean
          types_coupes?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          heures_calmes_debut?: string | null
          heures_calmes_fin?: string | null
          push_actif?: boolean
          types_coupes?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      produits: {
        Row: {
          archive_at: string | null
          categorie_id: string
          coup_de_coeur: boolean
          created_at: string
          delai_appro_jours: number | null
          description: string | null
          fiche: NonNullable<Json>
          id: string
          nom: string
          nouveau_jusqu_au: string | null
          prix_fcfa: number
          publie: boolean
          seuil_alerte: number
          sku: string
          slug: string
          stock_securite_jours: number | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archive_at?: string | null
          categorie_id: string
          coup_de_coeur?: boolean
          created_at?: string
          delai_appro_jours?: number | null
          description?: string | null
          fiche?: NonNullable<Json>
          id?: string
          nom: string
          nouveau_jusqu_au?: string | null
          prix_fcfa: number
          publie?: boolean
          seuil_alerte?: number
          sku: string
          slug: string
          stock_securite_jours?: number | null
          type: string
          updated_at?: string
        }
        Update: {
          archive_at?: string | null
          categorie_id?: string
          coup_de_coeur?: boolean
          created_at?: string
          delai_appro_jours?: number | null
          description?: string | null
          fiche?: NonNullable<Json>
          id?: string
          nom?: string
          nouveau_jusqu_au?: string | null
          prix_fcfa?: number
          publie?: boolean
          seuil_alerte?: number
          sku?: string
          slug?: string
          stock_securite_jours?: number | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "produits_categorie_id_fkey"
            columns: ["categorie_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          actif: boolean
          created_at: string
          id: string
          nom: string
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          created_at?: string
          id: string
          nom: string
          role: string
          updated_at?: string
        }
        Update: {
          actif?: boolean
          created_at?: string
          id?: string
          nom?: string
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      promotions: {
        Row: {
          actif: boolean
          created_at: string
          created_by: string | null
          debut: string
          fin: string | null
          id: string
          libelle: string | null
          mode: string
          produit_id: string
          updated_at: string
          valeur: number
          variante_id: string | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          created_at?: string
          created_by?: string | null
          debut?: string
          fin?: string | null
          id?: string
          libelle?: string | null
          mode: string
          produit_id: string
          updated_at?: string
          valeur: number
          variante_id?: string | null
        }
        Update: {
          actif?: boolean
          created_at?: string
          created_by?: string | null
          debut?: string
          fin?: string | null
          id?: string
          libelle?: string | null
          mode?: string
          produit_id?: string
          updated_at?: string
          valeur?: number
          variante_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "promotions_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "produits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotions_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["produit_id"]
          },
          {
            foreignKeyName: "promotions_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotions_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      reception_lignes: {
        Row: {
          cout_revient_unitaire_fcfa: number | null
          cout_unitaire_fcfa: number | null
          id: string
          part_frais_fcfa: number
          quantite: number
          quantite_sans_cout: number | null
          reception_id: string
          variante_id: string
          vendues_avant_valorisation: number | null
        }
        ComputedFields: never
        Insert: {
          cout_revient_unitaire_fcfa?: number | null
          cout_unitaire_fcfa?: number | null
          id?: string
          part_frais_fcfa?: number
          quantite: number
          quantite_sans_cout?: number | null
          reception_id: string
          variante_id: string
          vendues_avant_valorisation?: number | null
        }
        Update: {
          cout_revient_unitaire_fcfa?: number | null
          cout_unitaire_fcfa?: number | null
          id?: string
          part_frais_fcfa?: number
          quantite?: number
          quantite_sans_cout?: number | null
          reception_id?: string
          variante_id?: string
          vendues_avant_valorisation?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "reception_lignes_reception_id_fkey"
            columns: ["reception_id"]
            isOneToOne: false
            referencedRelation: "receptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reception_lignes_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reception_lignes_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      receptions: {
        Row: {
          auteur_id: string | null
          cle_valorisation: string | null
          created_at: string
          date_reception: string
          fournisseur_id: string | null
          frais_annexes_fcfa: number
          id: string
          mode_paiement: string | null
          note: string | null
          reference_fournisseur: string | null
          total_fcfa: number | null
          valorisee_at: string | null
          valorisee_par: string | null
        }
        ComputedFields: never
        Insert: {
          auteur_id?: string | null
          cle_valorisation?: string | null
          created_at?: string
          date_reception?: string
          fournisseur_id?: string | null
          frais_annexes_fcfa?: number
          id?: string
          mode_paiement?: string | null
          note?: string | null
          reference_fournisseur?: string | null
          total_fcfa?: number | null
          valorisee_at?: string | null
          valorisee_par?: string | null
        }
        Update: {
          auteur_id?: string | null
          cle_valorisation?: string | null
          created_at?: string
          date_reception?: string
          fournisseur_id?: string | null
          frais_annexes_fcfa?: number
          id?: string
          mode_paiement?: string | null
          note?: string | null
          reference_fournisseur?: string | null
          total_fcfa?: number | null
          valorisee_at?: string | null
          valorisee_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "receptions_fournisseur_id_fkey"
            columns: ["fournisseur_id"]
            isOneToOne: false
            referencedRelation: "fournisseurs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receptions_mode_paiement_fkey"
            columns: ["mode_paiement"]
            isOneToOne: false
            referencedRelation: "modes_paiement"
            referencedColumns: ["code"]
          },
        ]
      }
      rendez_vous: {
        Row: {
          annule_at: string | null
          annule_par: string | null
          cle_idempotence: string | null
          cliente_id: string
          cloture_at: string | null
          confirme_at: string | null
          created_at: string
          debut: string
          fin: string
          id: string
          message_whatsapp_ouvert_at: string | null
          motif_annulation: string | null
          notes: string | null
          occupe_debut: string
          occupe_fin: string
          prix_snapshot_fcfa: number | null
          rappel_envoye_at: string | null
          reference: string
          service_id: string
          service_nom_snapshot: string | null
          statut: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          annule_at?: string | null
          annule_par?: string | null
          cle_idempotence?: string | null
          cliente_id: string
          cloture_at?: string | null
          confirme_at?: string | null
          created_at?: string
          debut: string
          fin: string
          id?: string
          message_whatsapp_ouvert_at?: string | null
          motif_annulation?: string | null
          notes?: string | null
          occupe_debut: string
          occupe_fin: string
          prix_snapshot_fcfa?: number | null
          rappel_envoye_at?: string | null
          reference?: string
          service_id: string
          service_nom_snapshot?: string | null
          statut?: string
          updated_at?: string
        }
        Update: {
          annule_at?: string | null
          annule_par?: string | null
          cle_idempotence?: string | null
          cliente_id?: string
          cloture_at?: string | null
          confirme_at?: string | null
          created_at?: string
          debut?: string
          fin?: string
          id?: string
          message_whatsapp_ouvert_at?: string | null
          motif_annulation?: string | null
          notes?: string | null
          occupe_debut?: string
          occupe_fin?: string
          prix_snapshot_fcfa?: number | null
          rappel_envoye_at?: string | null
          reference?: string
          service_id?: string
          service_nom_snapshot?: string | null
          statut?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rendez_vous_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rendez_vous_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      rendez_vous_historique: {
        Row: {
          auteur_id: string | null
          created_at: string
          evenement: string
          id: number
          motif: string | null
          rendez_vous_id: string
          statut_apres: string
          statut_avant: string | null
        }
        ComputedFields: never
        Insert: {
          auteur_id?: string | null
          created_at?: string
          evenement: string
          id?: never
          motif?: string | null
          rendez_vous_id: string
          statut_apres: string
          statut_avant?: string | null
        }
        Update: {
          auteur_id?: string | null
          created_at?: string
          evenement?: string
          id?: never
          motif?: string | null
          rendez_vous_id?: string
          statut_apres?: string
          statut_avant?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rendez_vous_historique_rendez_vous_id_fkey"
            columns: ["rendez_vous_id"]
            isOneToOne: false
            referencedRelation: "rendez_vous"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          archive_at: string | null
          coup_de_coeur: boolean
          created_at: string
          description: string | null
          duree_minutes: number | null
          id: string
          image: string | null
          mode_reservation: string
          nom: string
          ordre: number
          prix_fcfa: number
          publie: boolean
          slug: string
          tampon_apres_minutes: number
          tampon_avant_minutes: number
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archive_at?: string | null
          coup_de_coeur?: boolean
          created_at?: string
          description?: string | null
          duree_minutes?: number | null
          id?: string
          image?: string | null
          mode_reservation?: string
          nom: string
          ordre?: number
          prix_fcfa: number
          publie?: boolean
          slug: string
          tampon_apres_minutes?: number
          tampon_avant_minutes?: number
          type: string
          updated_at?: string
        }
        Update: {
          archive_at?: string | null
          coup_de_coeur?: boolean
          created_at?: string
          description?: string | null
          duree_minutes?: number | null
          id?: string
          image?: string | null
          mode_reservation?: string
          nom?: string
          ordre?: number
          prix_fcfa?: number
          publie?: boolean
          slug?: string
          tampon_apres_minutes?: number
          tampon_avant_minutes?: number
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      stocks: {
        Row: {
          disponible: number | null
          emplacement_id: number
          physique: number
          reserve: number
          updated_at: string
          variante_id: string
        }
        ComputedFields: never
        Insert: {
          disponible?: never
          emplacement_id: number
          physique?: number
          reserve?: number
          updated_at?: string
          variante_id: string
        }
        Update: {
          disponible?: never
          emplacement_id?: number
          physique?: number
          reserve?: number
          updated_at?: string
          variante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stocks_emplacement_id_fkey"
            columns: ["emplacement_id"]
            isOneToOne: false
            referencedRelation: "emplacements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stocks_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stocks_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      variantes: {
        Row: {
          actif: boolean
          attributs: NonNullable<Json>
          created_at: string
          id: string
          libelle: string
          prix_fcfa: number | null
          produit_id: string
          sku: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          attributs?: NonNullable<Json>
          created_at?: string
          id?: string
          libelle: string
          prix_fcfa?: number | null
          produit_id: string
          sku: string
          updated_at?: string
        }
        Update: {
          actif?: boolean
          attributs?: NonNullable<Json>
          created_at?: string
          id?: string
          libelle?: string
          prix_fcfa?: number | null
          produit_id?: string
          sku?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "variantes_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "produits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "variantes_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["produit_id"]
          },
        ]
      }
      vente_lignes: {
        Row: {
          id: string
          intervenante_id: string | null
          nom_snapshot: string
          position: number
          prix_catalogue_fcfa: number
          prix_unitaire_fcfa: number
          quantite: number
          quantite_retournee: number
          remise_repartie_fcfa: number
          service_id: string | null
          total_ligne_fcfa: number
          type: string
          variante_id: string | null
          vente_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          intervenante_id?: string | null
          nom_snapshot: string
          position: number
          prix_catalogue_fcfa: number
          prix_unitaire_fcfa: number
          quantite: number
          quantite_retournee?: number
          remise_repartie_fcfa?: number
          service_id?: string | null
          total_ligne_fcfa: number
          type?: string
          variante_id?: string | null
          vente_id: string
        }
        Update: {
          id?: string
          intervenante_id?: string | null
          nom_snapshot?: string
          position?: number
          prix_catalogue_fcfa?: number
          prix_unitaire_fcfa?: number
          quantite?: number
          quantite_retournee?: number
          remise_repartie_fcfa?: number
          service_id?: string | null
          total_ligne_fcfa?: number
          type?: string
          variante_id?: string | null
          vente_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vente_lignes_intervenante_id_fkey"
            columns: ["intervenante_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vente_lignes_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vente_lignes_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vente_lignes_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
          {
            foreignKeyName: "vente_lignes_vente_id_fkey"
            columns: ["vente_id"]
            isOneToOne: false
            referencedRelation: "ventes"
            referencedColumns: ["id"]
          },
        ]
      }
      vente_lignes_couts: {
        Row: {
          cout_unitaire_fige_fcfa: number
          created_at: string
          estime: boolean
          ligne_id: string
        }
        ComputedFields: never
        Insert: {
          cout_unitaire_fige_fcfa: number
          created_at?: string
          estime?: boolean
          ligne_id: string
        }
        Update: {
          cout_unitaire_fige_fcfa?: number
          created_at?: string
          estime?: boolean
          ligne_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vente_lignes_couts_ligne_id_fkey"
            columns: ["ligne_id"]
            isOneToOne: true
            referencedRelation: "vente_lignes"
            referencedColumns: ["id"]
          },
        ]
      }
      vente_retour_lignes: {
        Row: {
          quantite: number
          remis_en_stock: boolean
          retour_id: string
          valeur_fcfa: number
          vente_ligne_id: string
        }
        ComputedFields: never
        Insert: {
          quantite: number
          remis_en_stock: boolean
          retour_id: string
          valeur_fcfa: number
          vente_ligne_id: string
        }
        Update: {
          quantite?: number
          remis_en_stock?: boolean
          retour_id?: string
          valeur_fcfa?: number
          vente_ligne_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vente_retour_lignes_retour_id_fkey"
            columns: ["retour_id"]
            isOneToOne: false
            referencedRelation: "vente_retours"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vente_retour_lignes_vente_ligne_id_fkey"
            columns: ["vente_ligne_id"]
            isOneToOne: false
            referencedRelation: "vente_lignes"
            referencedColumns: ["id"]
          },
        ]
      }
      vente_retours: {
        Row: {
          auteur_id: string | null
          cle_idempotence: string
          created_at: string
          id: string
          montant_fcfa: number
          motif: string
          rembourse_fcfa: number
          type: string
          vente_id: string
        }
        ComputedFields: never
        Insert: {
          auteur_id?: string | null
          cle_idempotence: string
          created_at?: string
          id?: string
          montant_fcfa: number
          motif: string
          rembourse_fcfa?: number
          type: string
          vente_id: string
        }
        Update: {
          auteur_id?: string | null
          cle_idempotence?: string
          created_at?: string
          id?: string
          montant_fcfa?: number
          motif?: string
          rembourse_fcfa?: number
          type?: string
          vente_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vente_retours_vente_id_fkey"
            columns: ["vente_id"]
            isOneToOne: false
            referencedRelation: "ventes"
            referencedColumns: ["id"]
          },
        ]
      }
      ventes: {
        Row: {
          annulee_at: string | null
          annulee_par: string | null
          appareil: string | null
          auteur_id: string | null
          canal: string
          cle_idempotence: string
          cliente_id: string | null
          created_at: string
          date_vente: string
          encaisse_fcfa: number
          enregistree_at: string
          id: string
          montant_retourne_fcfa: number
          motif_annulation: string | null
          nom_client_libre: string | null
          note: string | null
          reference: string
          remise_fcfa: number
          sous_total_fcfa: number
          statut: string
          statut_paiement: string
          total_fcfa: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          annulee_at?: string | null
          annulee_par?: string | null
          appareil?: string | null
          auteur_id?: string | null
          canal?: string
          cle_idempotence: string
          cliente_id?: string | null
          created_at?: string
          date_vente: string
          encaisse_fcfa?: number
          enregistree_at?: string
          id?: string
          montant_retourne_fcfa?: number
          motif_annulation?: string | null
          nom_client_libre?: string | null
          note?: string | null
          reference: string
          remise_fcfa?: number
          sous_total_fcfa: number
          statut?: string
          statut_paiement?: string
          total_fcfa: number
          updated_at?: string
        }
        Update: {
          annulee_at?: string | null
          annulee_par?: string | null
          appareil?: string | null
          auteur_id?: string | null
          canal?: string
          cle_idempotence?: string
          cliente_id?: string | null
          created_at?: string
          date_vente?: string
          encaisse_fcfa?: number
          enregistree_at?: string
          id?: string
          montant_retourne_fcfa?: number
          motif_annulation?: string | null
          nom_client_libre?: string | null
          note?: string | null
          reference?: string
          remise_fcfa?: number
          sous_total_fcfa?: number
          statut?: string
          statut_paiement?: string
          total_fcfa?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ventes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      verrous_stock: {
        Row: {
          modifiable_jusqu_a: string
          modifie_at: string
          modifie_par: string | null
          variante_id: string
        }
        ComputedFields: never
        Insert: {
          modifiable_jusqu_a: string
          modifie_at: string
          modifie_par?: string | null
          variante_id: string
        }
        Update: {
          modifiable_jusqu_a?: string
          modifie_at?: string
          modifie_par?: string | null
          variante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "verrous_stock_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: true
            referencedRelation: "variantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verrous_stock_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: true
            referencedRelation: "vue_stock"
            referencedColumns: ["variante_id"]
          },
        ]
      }
      villes: {
        Row: {
          actif: boolean
          devise: string
          fuseau: string
          id: number
          indicatif: string
          latitude: number | null
          longitude: number | null
          nom: string
          ordre: number
          pays: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          devise: string
          fuseau: string
          id?: never
          indicatif: string
          latitude?: number | null
          longitude?: number | null
          nom: string
          ordre?: number
          pays: string
        }
        Update: {
          actif?: boolean
          devise?: string
          fuseau?: string
          id?: never
          indicatif?: string
          latitude?: number | null
          longitude?: number | null
          nom?: string
          ordre?: number
          pays?: string
        }
        Relationships: [
          {
            foreignKeyName: "villes_pays_fk"
            columns: ["pays"]
            isOneToOne: false
            referencedRelation: "pays"
            referencedColumns: ["code"]
          },
        ]
      }
    }
    Views: {
      vue_stock: {
        Row: {
          categorie: string | null
          categorie_id: string | null
          delai_appro_jours: number | null
          disponible: number | null
          libelle: string | null
          mis_a_jour_le: string | null
          modifiable_jusqu_a: string | null
          modifie_at: string | null
          modifie_par: string | null
          physique: number | null
          prix_fcfa: number | null
          produit: string | null
          produit_id: string | null
          publie: boolean | null
          reserve: number | null
          secondes_restantes: number | null
          seuil_alerte: number | null
          sku: string | null
          slug: string | null
          statut: string | null
          stock_securite_jours: number | null
          variante_id: string | null
          vendus: number | null
          vendus_30j: number | null
          verrouille: boolean | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "produits_categorie_id_fkey"
            columns: ["categorie_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      ajouter_format: { Args: { p: Json }; Returns: string }
      ajouter_paiement: { Args: { p_paiement: Json }; Returns: Json }
      ajuster_stock: {
        Args: {
          p_cle_idempotence: string
          p_confirme?: boolean
          p_delta: number
          p_motif: string
          p_variante_id: string
        }
        Returns: Json
      }
      alertes_a_prevenir: { Args: Record<PropertyKey, never>; Returns: Json }
      analyse_produits: { Args: Record<PropertyKey, never>; Returns: Json }
      annoter_cliente: {
        Args: { p_id: string; p_notes: string }
        Returns: undefined
      }
      annoter_commande: {
        Args: { p_id: string; p_notes: string }
        Returns: undefined
      }
      annuler_commande: {
        Args: { p_id: string; p_motif: string }
        Returns: Json
      }
      annuler_depense: {
        Args: { p_cle_idempotence: string; p_id: string; p_motif: string }
        Returns: Json
      }
      annuler_paiement: {
        Args: { p_cle_idempotence: string; p_id: string; p_motif: string }
        Returns: Json
      }
      annuler_rendez_vous: {
        Args: { p_id: string; p_motif: string }
        Returns: Json
      }
      annuler_rendez_vous_cliente: {
        Args: { p_reference: string; p_telephone: string }
        Returns: Json
      }
      annuler_vente: {
        Args: {
          p_cle_idempotence: string
          p_id: string
          p_mode_remboursement?: string
          p_motif: string
        }
        Returns: Json
      }
      articles_caisse: {
        Args: Record<PropertyKey, never>
        Returns: {
          categorie: string
          disponible: number
          en_inventaire: boolean
          libelle: string
          prix_base_fcfa: number
          prix_fcfa: number
          produit: string
          promotion_fin: string
          promotion_libelle: string
          publie: boolean
          reduction_pct: number
          sku: string
          variante_id: string
        }[]
      }
      bloquer_creneau: {
        Args: { p_debut: string; p_fin: string; p_motif: string }
        Returns: string
      }
      carte_activite: { Args: { p_au: string; p_du: string }; Returns: Json }
      carte_publique: { Args: Record<PropertyKey, never>; Returns: Json }
      cloturer_inventaire_ouverture: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cloturer_rendez_vous: {
        Args: { p_id: string; p_issue: string }
        Returns: Json
      }
      confirmer_commande: { Args: { p_id: string }; Returns: Json }
      confirmer_rendez_vous: { Args: { p_id: string }; Returns: Json }
      corriger_inventaire: {
        Args: {
          p_cle_idempotence: string
          p_motif: string
          p_quantite_comptee: number
          p_variante_id: string
        }
        Returns: number
      }
      creer_commande: { Args: { p_commande: Json }; Returns: Json }
      creer_produit: { Args: { p: Json }; Returns: string }
      creneaux_disponibles: {
        Args: { p_au: string; p_du: string; p_service_id: string }
        Returns: string[]
      }
      creneaux_report: {
        Args: { p_id: string; p_jour: string }
        Returns: string[]
      }
      declarer_perte: {
        Args: {
          p_cle_idempotence: string
          p_motif: string
          p_quantite: number
          p_variante_id: string
        }
        Returns: number
      }
      definir_cout: {
        Args: {
          p_cle_idempotence: string
          p_cout_fcfa: number
          p_motif: string
          p_variante_id: string
        }
        Returns: Json
      }
      demander_alerte_retour_stock: {
        Args: {
          p_consentement: boolean
          p_nom: string
          p_telephone: string
          p_variante_id: string
        }
        Returns: string
      }
      demander_prestation: { Args: { p: Json }; Returns: Json }
      desactiver_promotion: { Args: { p_id: string }; Returns: undefined }
      deverrouiller_stock: {
        Args: { p_motif: string; p_variante_id: string }
        Returns: string
      }
      disponibilite_variantes: {
        Args: { p_variante_ids: string[] }
        Returns: {
          statut: string
          variante_id: string
        }[]
      }
      enregistrer_abonnement_push: {
        Args: {
          p_auth: string
          p_endpoint: string
          p_p256dh: string
          p_user_agent?: string
        }
        Returns: undefined
      }
      enregistrer_depense: { Args: { p_depense: Json }; Returns: Json }
      enregistrer_paiement: {
        Args: {
          p_id: string
          p_mode: string
          p_montant_fcfa: number
          p_reference?: string
        }
        Returns: Json
      }
      enregistrer_preferences_notifications: {
        Args: {
          p_heures_calmes_debut?: string
          p_heures_calmes_fin?: string
          p_types_coupes: string[]
        }
        Returns: undefined
      }
      enregistrer_promotion: { Args: { p: Json }; Returns: string }
      enregistrer_vente: { Args: { p_vente: Json }; Returns: Json }
      entree_stock: {
        Args: {
          p_cle_idempotence: string
          p_motif?: string
          p_quantite: number
          p_reception_id?: string
          p_variante_id: string
        }
        Returns: number
      }
      expedier_commande: { Args: { p_id: string }; Returns: Json }
      fermer_journee: {
        Args: { p_date: string; p_motif: string }
        Returns: undefined
      }
      historique_reglages: { Args: { p_variante_id: string }; Returns: Json }
      inventaire_en_cours: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      inventaire_ouverture: { Args: Record<PropertyKey, never>; Returns: Json }
      inventaire_ouverture_a_compter: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      journal_centralise: {
        Args: {
          p_au?: string | null
          p_auteur?: string | null
          p_du?: string | null
          p_limite?: number
          p_module?: string | null
          p_page?: number
          p_recherche?: string | null
          p_vue?: string
        }
        Returns: Json
      }
      journal_marquer_consulte: {
        Args: { p_evenement_id: string; p_source: string }
        Returns: undefined
      }
      lister_receptions: { Args: { p_limite?: number }; Returns: Json }
      livrer_commande: { Args: { p_id: string }; Returns: Json }
      marquer_alerte_prevenue: { Args: { p_id: string }; Returns: undefined }
      marquer_notifications_lues: {
        Args: { p_ids?: number[] }
        Returns: undefined
      }
      marquer_rappel_envoye: { Args: { p_id: string }; Returns: undefined }
      meilleures_ventes: { Args: Record<PropertyKey, never>; Returns: string[] }
      mes_notifications: { Args: { p_limite?: number }; Returns: Json }
      message_whatsapp_commande: { Args: { p_id: string }; Returns: string }
      modifier_article: { Args: { p: Json }; Returns: undefined }
      obtenir_vente: { Args: { p_id: string }; Returns: Json }
      ouvrir_inventaire_ouverture: {
        Args: { p_cle_idempotence: string }
        Returns: Json
      }
      paiements_commande: { Args: { p_id: string }; Returns: Json }
      prestations_tres_demandees: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      promotions_en_cours: {
        Args: Record<PropertyKey, never>
        Returns: {
          fin: string
          libelle: string
          prix_base: number
          prix_promo: number
          reduction: number
          variante_id: string
        }[]
      }
      rappels_a_envoyer: { Args: Record<PropertyKey, never>; Returns: Json }
      receptionner: { Args: { p_reception: Json }; Returns: string }
      recu_vente: { Args: { p_id: string }; Returns: string }
      regler_alertes_stock: {
        Args: {
          p_delai_appro_jours: number
          p_produit_id: string
          p_seuil_alerte: number
          p_stock_securite_jours: number
        }
        Returns: undefined
      }
      regler_remise_max: { Args: { p_pourcent: number }; Returns: number }
      reprogrammer_rendez_vous: {
        Args: { p_debut: string; p_id: string; p_motif?: string }
        Returns: Json
      }
      reserver_rendez_vous: { Args: { p_rdv: Json }; Returns: Json }
      retirer_blocage: { Args: { p_id: string }; Returns: undefined }
      retourner_commande: {
        Args: { p_id: string; p_lignes: Json; p_motif: string }
        Returns: Json
      }
      retourner_vente: { Args: { p_retour: Json }; Returns: Json }
      rouvrir_inventaire_ouverture: { Args: { p_motif: string }; Returns: Json }
      rouvrir_journee: { Args: { p_date: string }; Returns: undefined }
      saisir_inventaire_ouverture: { Args: { p: Json }; Returns: Json }
      signaler_ouverture_whatsapp: {
        Args: { p_reference: string; p_telephone: string }
        Returns: boolean
      }
      signaler_ouverture_whatsapp_rdv: {
        Args: { p_reference: string; p_telephone: string }
        Returns: boolean
      }
      suivre_commande: {
        Args: { p_reference: string; p_telephone: string }
        Returns: Json
      }
      suivre_rendez_vous: {
        Args: { p_reference: string; p_telephone: string }
        Returns: Json
      }
      tableau_de_bord: { Args: { p_au: string; p_du: string }; Returns: Json }
      tableau_stock: { Args: Record<PropertyKey, never>; Returns: Json }
      traiter_demande_prestation: {
        Args: { p_id: string; p_statut: string }
        Returns: undefined
      }
      valoriser_reception: { Args: { p_valorisation: Json }; Returns: string }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
