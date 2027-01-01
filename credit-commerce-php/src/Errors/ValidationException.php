<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * ERREUR_VALIDATION (422): details.champs = {"<field>": ["message", ...]}.
 */
class ValidationException extends ApiException
{
    public const KIND = 'validation';

    /** @return array<string, list<string>> field name (API name) => messages */
    public function getFieldErrors(): array
    {
        $fields = $this->getDetails()['champs'] ?? [];
        $out = [];
        if (is_array($fields)) {
            foreach ($fields as $name => $messages) {
                $out[(string) $name] = array_values(array_filter((array) $messages, 'is_string'));
            }
        }

        return $out;
    }
}
