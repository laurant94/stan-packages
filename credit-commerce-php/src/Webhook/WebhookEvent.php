<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Webhook;

use Stan\CreditCommerce\Model\CreditRequest;
use Stan\CreditCommerce\Model\CreditReturn;
use Stan\CreditCommerce\Model\Membership;
use Stan\CreditCommerce\Model\RequestRef;
use Stan\CreditCommerce\Support\Data;

/**
 * Verified webhook event {id, type, cree_le, donnees}. Order is not guaranteed and duplicates happen: deduplicate
 * on $id and, when in doubt, re-read the request with getRequest() (source of truth).
 */
final class WebhookEvent
{
    /** @param array<array-key, mixed> $data donnees, unchanged */
    public function __construct(
        public readonly string $id,
        public readonly string $type,
        /** Date of the event (not of the delivery attempt). */
        public readonly ?string $createdAt,
        public readonly array $data,
        /** Full request for demande.*, adhesion.* and retour.* events. */
        public readonly ?CreditRequest $request,
        /** {id, reference_commande, statut}: always set (short form for credit.solde and echeance.*). */
        public readonly RequestRef $requestRef,
        public readonly ?Membership $membership,
        public readonly ?CreditReturn $return,
        /** credit.solde: credit.solde_le */
        public readonly ?string $creditSettledAt,
        public readonly ?Instalment $instalment,
        public readonly int $deliveryAttempt = 1,
    ) {
    }

    /** @param array<array-key, mixed> $payload decoded body */
    public static function fromArray(array $payload, int $deliveryAttempt = 1): self
    {
        $type = Data::str($payload, 'type');
        $data = Data::arr($payload, 'donnees');
        $demande = Data::arr($data, 'demande');
        $short = in_array($type, EventType::SHORT_REQUEST_EVENTS, true) || ! array_key_exists('livraison', $demande);
        $credit = Data::narr($data, 'credit');

        return new self(
            Data::str($payload, 'id'),
            $type,
            Data::nstr($payload, 'cree_le'),
            $data,
            ! $short ? CreditRequest::fromArray($demande) : null,
            RequestRef::fromArray($demande),
            is_array($data['adhesion'] ?? null) ? Membership::fromArray($data['adhesion']) : null,
            is_array($data['retour'] ?? null) ? CreditReturn::fromArray($data['retour']) : null,
            $credit !== null ? Data::nstr($credit, 'solde_le') : null,
            is_array($data['echeance'] ?? null) ? Instalment::fromArray($data['echeance']) : null,
            $deliveryAttempt,
        );
    }

    /** Status of the request carried by the event. */
    public function status(): string
    {
        return $this->requestRef->status;
    }

    public function isRequestEvent(): bool
    {
        return str_starts_with($this->type, 'credit_commerce.demande.');
    }
}
