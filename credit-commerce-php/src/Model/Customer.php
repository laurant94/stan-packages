<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

/**
 * Optional customer block of a request creation (client.*).
 *
 * identifier = member or account number: the request is reserved to that member and he is notified in the app.
 * lastName, firstName, phone and email only pre-fill the online membership form; they are personal data: send them
 * only when the customer chose the credit, never log them. The API never returns them.
 */
final class Customer
{
    public function __construct(
        public readonly ?string $identifier = null,
        public readonly ?string $lastName = null,
        public readonly ?string $firstName = null,
        public readonly ?string $phone = null,
        public readonly ?string $email = null,
    ) {
    }

    /** @return array<string, string> */
    public function toApi(): array
    {
        return array_filter([
            'identifiant' => $this->identifier,
            'nom' => $this->lastName,
            'prenom' => $this->firstName,
            'telephone' => $this->phone,
            'email' => $this->email,
        ], static fn ($v) => $v !== null);
    }
}
