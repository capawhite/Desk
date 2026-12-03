<?php
/**
 * POST /module/deskauth/register
 */

if (!defined('_PS_VERSION_')) {
    exit;
}

require_once dirname(__FILE__) . '/../../classes/DeskAuthApi.php';

class DeskauthRegisterModuleFrontController extends ModuleFrontController
{
    public $ssl = true;
    public $ajax = true;

    public function display()
    {
        return '';
    }

    public function initContent()
    {
        parent::initContent();

        DeskAuthApi::requirePostJson();
        DeskAuthApi::requireApiKey();
        list($email, $password) = DeskAuthApi::readCredentials();

        if (Customer::customerExists($email, true, true)) {
            DeskAuthApi::jsonError(409, 'An account with this email already exists.');
        }

        $customer = new Customer();
        $customer->firstname = 'EDAMI';
        $customer->lastname = 'Member';
        $customer->email = $email;
        $customer->id_gender = 0;
        $customer->newsletter = 0;
        $customer->optin = 0;
        $customer->active = 1;
        $customer->id_default_group = (int) Configuration::get('PS_CUSTOMER_GROUP');

        if (class_exists('\\PrestaShop\\PrestaShop\\Core\\Crypto\\Hashing')) {
            $crypto = new \PrestaShop\PrestaShop\Core\Crypto\Hashing();
            $customer->passwd = $crypto->hash($password);
        } else {
            $customer->passwd = Tools::hash($password);
        }

        try {
            $ok = $customer->add();
        } catch (Exception $e) {
            DeskAuthApi::jsonError(400, 'Registration failed.');
        }

        if (!$ok || !(int) $customer->id) {
            DeskAuthApi::jsonError(400, 'Registration failed.');
        }

        $defaultGroup = (int) $customer->id_default_group;
        if ($defaultGroup > 0) {
            $customer->updateGroup([$defaultGroup]);
        }

        DeskAuthApi::jsonOk(DeskAuthApi::customerPayload($customer));
    }
}
