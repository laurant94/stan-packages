<?php

// Configuration of the Stan online purchase credit SDK (one IMF). Keep the secrets in .env, never in the code.
return [
    'base_url' => env('STAN_CC_BASE_URL'), // e.g. https://sig.imf.example/api/externe/v1
    'api_key' => env('STAN_CC_API_KEY'),
    'webhook_secret' => env('STAN_CC_WEBHOOK_SECRET'), // whsec_...
    'timeout' => (float) env('STAN_CC_TIMEOUT', 15),
    'max_retries' => (int) env('STAN_CC_MAX_RETRIES', 2),
    'language' => env('STAN_CC_LANGUAGE'), // fr, en, es, de, it
    'log_channel' => env('STAN_CC_LOG_CHANNEL'), // null = default channel
];
