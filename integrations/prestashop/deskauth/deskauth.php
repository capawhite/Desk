<?php
/**
 * Desk auth bridge — JSON login/register for EDAMI Desk.
 *
 * @author EDAMI
 * @license AFL-3.0
 */

if (!defined('_PS_VERSION_')) {
    exit;
}

class Deskauth extends Module
{
    public const CONFIG_API_KEY = 'DESKAUTH_API_KEY';

    public function __construct()
    {
        $this->name = 'deskauth';
        $this->tab = 'administration';
        $this->version = '1.0.0';
        $this->author = 'EDAMI';
        $this->need_instance = 0;
        $this->bootstrap = true;
        $this->ps_versions_compliancy = [
            'min' => '1.7.0.0',
            'max' => _PS_VERSION_,
        ];

        parent::__construct();

        $this->displayName = $this->l('EDAMI Desk Auth');
        $this->description = $this->l(
            'JSON login/register endpoints for EDAMI Desk (same shop email/password).'
        );
        $this->confirmUninstall = $this->l('Uninstall Desk Auth?');
    }

    public function install()
    {
        return parent::install()
            && Configuration::updateValue(self::CONFIG_API_KEY, '');
    }

    public function uninstall()
    {
        Configuration::deleteByName(self::CONFIG_API_KEY);

        return parent::uninstall();
    }

    public function getContent()
    {
        $output = '';
        if (Tools::isSubmit('submitDeskauth')) {
            $key = trim((string) Tools::getValue(self::CONFIG_API_KEY));
            Configuration::updateValue(self::CONFIG_API_KEY, $key);
            $output .= $this->displayConfirmation($this->l('Settings saved.'));
        }

        $loginUrl = $this->context->link->getModuleLink($this->name, 'login', [], true);
        $registerUrl = $this->context->link->getModuleLink($this->name, 'register', [], true);

        $output .= '<div class="panel"><h3>' . $this->l('Endpoints') . '</h3>'
            . '<p><code>POST ' . htmlspecialchars($loginUrl, ENT_QUOTES, 'UTF-8') . '</code></p>'
            . '<p><code>POST ' . htmlspecialchars($registerUrl, ENT_QUOTES, 'UTF-8') . '</code></p>'
            . '<p>' . $this->l('Body JSON: {"email":"...","password":"..."}') . '</p>'
            . '<p>' . $this->l('Send the API key as Bearer token or HTTP Basic username (empty password).') . '</p>'
            . '</div>';

        return $output . $this->renderForm();
    }

    protected function renderForm()
    {
        $fields = [
            'form' => [
                'legend' => [
                    'title' => $this->l('Settings'),
                    'icon' => 'icon-cogs',
                ],
                'input' => [
                    [
                        'type' => 'text',
                        'label' => $this->l('API key'),
                        'name' => self::CONFIG_API_KEY,
                        'desc' => $this->l(
                            'Shared secret Desk will send. Use the same value as the PrestaShop webservice key.'
                        ),
                        'required' => true,
                    ],
                ],
                'submit' => [
                    'title' => $this->l('Save'),
                ],
            ],
        ];

        $helper = new HelperForm();
        $helper->module = $this;
        $helper->identifier = $this->identifier;
        $helper->token = Tools::getAdminTokenLite('AdminModules');
        $helper->currentIndex = AdminController::$currentIndex . '&configure=' . $this->name;
        $helper->default_form_language = (int) Configuration::get('PS_LANG_DEFAULT');
        $helper->allow_employee_form_lang = (int) Configuration::get('PS_BO_ALLOW_EMPLOYEE_FORM_LANG');
        $helper->submit_action = 'submitDeskauth';
        $helper->fields_value = [
            self::CONFIG_API_KEY => Configuration::get(self::CONFIG_API_KEY),
        ];

        return $helper->generateForm([$fields]);
    }
}
