<?php

// Configuration of the Stan online purchase credit SDK (one IMF). Keep the secrets in .env, never in the code.
// An empty variable (STAN_CC_LANGUAGE=) counts as unset: the default applies.
$env = static function (string $key, mixed $default = null): mixed {
    $value = env($key);

    return $value === null || (is_string($value) && trim($value) === '') ? $default : $value;
};

return [
    'base_url' => $env('STAN_CC_BASE_URL'), // e.g. https://sig.imf.example/api/externe/v1
    'api_key' => $env('STAN_CC_API_KEY'),
    'timeout' => (float) $env('STAN_CC_TIMEOUT', 15), // seconds
    'max_retries' => (int) $env('STAN_CC_MAX_RETRIES', 2),
    'max_retry_after' => (int) $env('STAN_CC_MAX_RETRY_AFTER', 60), // seconds; a longer Retry-After is thrown
    'retry_base_delay_ms' => (int) $env('STAN_CC_RETRY_BASE_DELAY_MS', 1000), // backoff: base x 1, 2, 4, capped at 8
    'user_agent_suffix' => $env('STAN_CC_USER_AGENT_SUFFIX'), // e.g. my-shop-plugin/1.2
    'language' => $env('STAN_CC_LANGUAGE'), // fr, en, es, de, it (null: no Accept-Language)
    'log_channel' => $env('STAN_CC_LOG_CHANNEL'), // null = default channel

    // Webhooks (CreditCommerce::verifyWebhook($request), WebhookVerifier binding)
    'webhook_secret' => $env('STAN_CC_WEBHOOK_SECRET'), // whsec_...
    'previous_webhook_secret' => $env('STAN_CC_WEBHOOK_SECRET_PREVIOUS'), // during a rotation only, tried second
    'webhook_tolerance' => (int) $env('STAN_CC_WEBHOOK_TOLERANCE', 300), // seconds
    'webhook_replay_store' => $env('STAN_CC_WEBHOOK_REPLAY_STORE', 'cache'), // cache (Cache::add, atomic) | none
    'webhook_replay_cache' => $env('STAN_CC_WEBHOOK_REPLAY_CACHE'), // cache store name (null: default store)
    'webhook_replay_ttl' => (int) $env('STAN_CC_WEBHOOK_REPLAY_TTL', 604800), // seconds (7 days)
];
