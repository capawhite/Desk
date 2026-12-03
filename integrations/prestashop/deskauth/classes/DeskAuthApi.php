<?php
/**
 * Shared JSON helpers for Desk auth front controllers.
 */

if (!defined('_PS_VERSION_')) {
    exit;
}

class DeskAuthApi
{
    public static function requirePostJson()
    {
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            self::jsonError(405, 'Method not allowed');
        }
    }

    public static function requireApiKey()
    {
        $expected = (string) Configuration::get(Deskauth::CONFIG_API_KEY);
        if ($expected === '') {
            self::jsonError(503, 'deskauth API key is not configured');
        }

        $provided = self::extractApiKey();
        if ($provided === '' || !hash_equals($expected, $provided)) {
            self::jsonError(401, 'Unauthorized');
        }
    }

    public static function extractApiKey()
    {
        $header = '';
        if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
            $header = (string) $_SERVER['HTTP_AUTHORIZATION'];
        } elseif (!empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
            $header = (string) $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
        }

        if (stripos($header, 'Bearer ') === 0) {
            return trim(substr($header, 7));
        }

        if (stripos($header, 'Basic ') === 0) {
            $decoded = base64_decode(substr($header, 6), true);
            if ($decoded !== false && strpos($decoded, ':') !== false) {
                return (string) explode(':', $decoded, 2)[0];
            }
        }

        if (isset($_SERVER['PHP_AUTH_USER']) && $_SERVER['PHP_AUTH_USER'] !== '') {
            return (string) $_SERVER['PHP_AUTH_USER'];
        }

        return '';
    }

    public static function readCredentials()
    {
        $raw = Tools::file_get_contents('php://input');
        $data = json_decode($raw ?: '', true);
        if (!is_array($data)) {
            $data = [
                'email' => Tools::getValue('email'),
                'password' => Tools::getValue('password'),
            ];
        }

        $email = isset($data['email']) ? trim(Tools::strtolower((string) $data['email'])) : '';
        $password = isset($data['password']) ? (string) $data['password'] : '';

        if ($email === '' || $password === '') {
            self::jsonError(400, 'email and password are required');
        }
        if (!Validate::isEmail($email)) {
            self::jsonError(400, 'Enter a valid email address.');
        }
        if (Tools::strlen($password) < 8) {
            self::jsonError(400, 'Password must be at least 8 characters.');
        }

        return [$email, $password];
    }

    public static function customerPayload(Customer $customer)
    {
        $groupIds = [];
        foreach (Customer::getGroupsStatic((int) $customer->id) as $gid) {
            $groupIds[] = (int) $gid;
        }

        return [
            'customer_id' => (int) $customer->id,
            'email' => (string) $customer->email,
            'group_ids' => $groupIds,
        ];
    }

    public static function jsonOk(array $payload)
    {
        self::emit(200, $payload);
    }

    public static function jsonError($status, $message)
    {
        self::emit((int) $status, ['error' => (string) $message]);
    }

    protected static function emit($status, array $payload)
    {
        if (!headers_sent()) {
            header('Content-Type: application/json; charset=utf-8');
            http_response_code($status);
        }
        echo json_encode($payload);
        exit;
    }
}
