<?php
/**
 * POST /module/deskauth/login
 */

if (!defined('_PS_VERSION_')) {
    exit;
}

require_once dirname(__FILE__) . '/../../classes/DeskAuthApi.php';

class DeskauthLoginModuleFrontController extends ModuleFrontController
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

        $customer = new Customer();
        $ok = $customer->getByEmail($email, $password);
        if (!$ok || !(int) $customer->id || !(int) $customer->active) {
            DeskAuthApi::jsonError(401, 'Invalid email or password.');
        }

        DeskAuthApi::jsonOk(DeskAuthApi::customerPayload($customer));
    }
}
