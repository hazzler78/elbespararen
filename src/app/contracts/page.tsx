"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { MapPin, CheckCircle2, AlertCircle } from "lucide-react";
import AppHeader from "@/components/AppHeader";
import PostalCodeInput from "@/components/PostalCodeInput";
import ProviderComparison from "@/components/ProviderComparison";
import ContactForm from "@/components/ContactForm";
import { BillData, SavingsCalculation, ElectricityProvider } from "@/lib/types";
import { calculateSavings } from "@/lib/calculations";
import { isValidSwedishPostalCode } from "@/lib/price-areas";
import SalesysEmbedModal from "@/components/SalesysEmbedModal";
import { getSalesysFormForProvider, type SalesysFormConfig } from "@/lib/salesys-forms";
import { trackCustomEvent } from "@/lib/analytics";

// Hårdkodade länkar som fallback
const DEFAULT_QUICK_ACTION_LINKS = {
  variable: "https://www.cheapenergy.se/teckna-elavtal/?src=Elbespararen",
  fixed: "https://www.svealandselbolag.se/teckna-elavtal/?src=Elbespararen"
};

const DEFAULT_QUICK_ACTION_NAMES = {
  variable: "Cheap Energy",
  fixed: "Svealands Elbolag",
};

export default function ContractsPage() {
  const router = useRouter();
  const [postalCode, setPostalCode] = useState("");
  const [priceArea, setPriceArea] = useState<string | null>(null);
  const [detectedArea, setDetectedArea] = useState<string | null>(null);
  const [showContracts, setShowContracts] = useState(false);
  const [lastSavedPostalCode, setLastSavedPostalCode] = useState<string | null>(null);
  const contactFormRef = useRef<HTMLDivElement>(null);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [quickActionLinks, setQuickActionLinks] = useState(DEFAULT_QUICK_ACTION_LINKS);
  const [quickProviders, setQuickProviders] = useState<{
    variable: ElectricityProvider | null;
    fixed: ElectricityProvider | null;
  }>({ variable: null, fixed: null });
  const [salesysEmbed, setSalesysEmbed] = useState<{
    form: SalesysFormConfig;
    providerName: string;
    providerId: string;
    contractType?: string;
    attributionReferrer?: string;
    externalUrl?: string;
  } | null>(null);

  // Cleanup timeout när komponenten unmountas
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, []);

  // Hämta länkar från "Mest populär" providers
  useEffect(() => {
    const fetchQuickActionLinks = async () => {
      try {
        // Hämta inställningar för best choice providers
        const settingsResponse = await fetch('/api/settings');
        if (!settingsResponse.ok) {
          // Använd fallback-länkarna vid fel
          setQuickActionLinks(DEFAULT_QUICK_ACTION_LINKS);
          return;
        }
        
        const settingsData = await settingsResponse.json() as { 
          success: boolean; 
          data?: { 
            bestChoiceProviderIdVariable?: string | null;
            bestChoiceProviderIdFixed?: string | null;
          } 
        };
        
        if (!settingsData.success || !settingsData.data) {
          setQuickActionLinks(DEFAULT_QUICK_ACTION_LINKS);
          return;
        }

        const variableId = settingsData.data.bestChoiceProviderIdVariable;
        const fixedId = settingsData.data.bestChoiceProviderIdFixed;

        // Hämta alla providers
        const providersResponse = await fetch('/api/providers');
        if (!providersResponse.ok) {
          setQuickActionLinks(DEFAULT_QUICK_ACTION_LINKS);
          return;
        }
        
        const providersData = await providersResponse.json() as { 
          success: boolean; 
          data?: ElectricityProvider[] 
        };
        
        if (!providersData.success || !providersData.data) {
          setQuickActionLinks(DEFAULT_QUICK_ACTION_LINKS);
          return;
        }

        const links = {
          variable: DEFAULT_QUICK_ACTION_LINKS.variable, // Fallback
          fixed: DEFAULT_QUICK_ACTION_LINKS.fixed // Fallback
        };
        const providers: {
          variable: ElectricityProvider | null;
          fixed: ElectricityProvider | null;
        } = { variable: null, fixed: null };

        // Hitta rörligt provider
        if (variableId) {
          const variableProvider = providersData.data.find(
            p => p.id === variableId && p.contractType === "rörligt"
          );
          if (variableProvider) {
            providers.variable = variableProvider;
            if (variableProvider.affiliateUrl) {
              links.variable = variableProvider.affiliateUrl;
            }
          }
        }

        // Hitta fastpris provider
        if (fixedId) {
          const fixedProvider = providersData.data.find(
            p => p.id === fixedId && p.contractType === "fastpris"
          );
          if (fixedProvider) {
            providers.fixed = fixedProvider;
            if (fixedProvider.affiliateUrl) {
              links.fixed = fixedProvider.affiliateUrl;
            }
          }
        }

        setQuickProviders(providers);
        setQuickActionLinks(links);
      } catch (error) {
        console.error('[ContractsPage] Error fetching quick action links:', error);
        // Använd fallback-länkarna vid fel
        setQuickActionLinks(DEFAULT_QUICK_ACTION_LINKS);
      }
    };

    fetchQuickActionLinks();
  }, []);

  // Funktion för att spara postal code analytics med debounce
  const savePostalCodeAnalytics = useCallback(async (
    postalCode: string,
    detectedArea: string | null,
    selectedArea: string,
    wasManuallyChanged: boolean
  ) => {
    // Förhindra att samma postnummer sparas flera gånger
    if (lastSavedPostalCode === postalCode) {
      return;
    }

    try {
      console.log('[ContractsPage] Saving postal code analytics:', { postalCode, detectedArea, selectedArea, wasManuallyChanged });
      const response = await fetch('/api/postal-code-analytics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          postalCode,
          detectedArea: detectedArea || undefined,
          selectedArea,
          wasManuallyChanged,
          pageContext: 'contracts'
        })
      });
      
      const result = await response.json();
      if (!response.ok) {
        console.error('[ContractsPage] Failed to save analytics:', result);
      } else {
        console.log('[ContractsPage] Analytics saved successfully:', result);
        setLastSavedPostalCode(postalCode);
      }
    } catch (error) {
      // Tyst fel - analytics ska inte påverka användarupplevelsen
      console.error('[ContractsPage] Failed to save postal code analytics:', error);
    }
  }, [lastSavedPostalCode]);

  const handlePostalCodeChange = (code: string, area: string | null, wasManuallyChanged?: boolean, detected?: string | null) => {
    setPostalCode(code);
    setPriceArea(area);
    if (detected !== undefined) {
      setDetectedArea(detected);
    }
    // Rensa tidigare timeout
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    // Spara analytics när både postnummer och område är valt (med debounce)
    if (code && area && isValidSwedishPostalCode(code)) {
      saveTimeoutRef.current = setTimeout(() => {
        savePostalCodeAnalytics(
          code,
          detected || null,
          area,
          wasManuallyChanged || false
        );
      }, 1000); // Vänta 1 sekund efter senaste ändringen
    }
  };

  const openQuickAction = (kind: "variable" | "fixed") => {
    const provider = quickProviders[kind];
    const providerName = provider?.name ?? DEFAULT_QUICK_ACTION_NAMES[kind];
    const form = getSalesysFormForProvider(providerName);
    const externalUrl =
      provider?.affiliateUrl || form?.signupUrl || quickActionLinks[kind];

    trackCustomEvent("contract_click", {
      provider_name: providerName,
      provider_id: provider?.id,
      contract_type: kind === "variable" ? "rörligt" : "fastpris",
      has_affiliate: !!provider?.affiliateUrl,
      has_salesys_embed: !!form,
      page_context: "contracts_quick",
    });

    if (form) {
      setSalesysEmbed({
        form,
        providerName: provider?.name || form.label,
        providerId: provider?.id || form.formId,
        contractType: kind === "variable" ? "rörligt" : "fastpris",
        attributionReferrer: provider?.affiliateUrl || form.signupUrl,
        externalUrl,
      });
      return;
    }

    window.open(externalUrl, "_blank", "noopener,noreferrer");
  };

  const handleViewContracts = () => {
    if (priceArea) {
      setShowContracts(true);
    }
  };

  const handleScrollToContact = () => {
    contactFormRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Skapa mock data för att visa avtal baserat på postnummer
  const createMockBillData = (area: string): BillData => {
    return {
      elnatCost: 200, // Nätavgift
      elhandelCost: 800, // Elhandelskostnad
      totalAmount: 1200, // Total belopp
      totalKWh: 400, // Exempel förbrukning
      period: "2024-01-01 - 2024-01-31",
      contractType: "rörligt",
      extraFeesTotal: 150,
      extraFeesDetailed: [
        {
          label: "Nätavgift",
          amount: 100,
          confidence: 0.9
        },
        {
          label: "Energiskatt",
          amount: 50,
          confidence: 0.9
        }
      ],
      confidence: 0.8,
      priceArea: area,
      postalCode: postalCode
    };
  };

  const mockBillData = priceArea ? createMockBillData(priceArea) : null;
  const savings = mockBillData ? calculateSavings(mockBillData) : null;

  return (
    <>
      <AppHeader showBackButton={true} backHref="/upload" />
      <main className="min-h-screen bg-background py-12 px-4">
        <div className="max-w-4xl mx-auto">
          {/* Header */}
        <div
          className="text-center mb-12"
        >
          <h1 className="text-3xl md:text-4xl font-bold mb-4">
            Se tillgängliga elavtal
          </h1>
          {!showContracts && (
            <p className="text-lg text-muted">
              Ange ditt postnummer för att se de bästa elavtalen i ditt område.
            </p>
          )}
        </div>

        {!showContracts ? (
          /* Postal Code Input */
          <div
            className="max-w-md mx-auto"
          >
            <div className="bg-white rounded-lg border border-border p-6 shadow-sm">
              <div className="text-center mb-6">
                <MapPin className="w-12 h-12 text-primary mx-auto mb-4" />
                <h2 className="text-xl font-semibold mb-2">Var bor du?</h2>
                <p className="text-muted text-sm">
                  Vi behöver ditt postnummer för att visa rätt priser för ditt område.
                </p>
                <p className="text-xs text-red-600 mt-2 font-medium">
                  * Postnummer är obligatoriskt
                </p>
              </div>

              <PostalCodeInput
                value={postalCode}
                onChange={handlePostalCodeChange}
                className="mb-6"
              />

              <button
                onClick={handleViewContracts}
                disabled={!priceArea || postalCode.length === 0}
                className="w-full py-3 px-6 bg-primary text-white font-semibold rounded-lg hover:bg-primary/90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200"
              >
                {!postalCode ? 'Ange postnummer först' : !priceArea ? 'Ogiltigt postnummer' : 'Visa avtal för mitt område'}
              </button>
            </div>
          </div>
        ) : (
          /* Contracts Display */
          <div
          >
            {/* Area Info */}
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-8">
              <div className="flex items-center gap-2 mb-4">
                <MapPin className="w-5 h-5 text-blue-600" />
                <div>
                  <p className="font-medium text-blue-800">
                    Visar avtal för {postalCode}
                  </p>
                  <p className="text-sm text-blue-600">
                    Teckna avtal direkt med snabbval nedan, eller ange din förbrukning längre ner för att se exakta priser
                  </p>
                </div>
              </div>
              {/* Quick action buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                <button
                  type="button"
                  onClick={() => openQuickAction("variable")}
                  className="w-full py-3 px-6 bg-white border-2 border-primary text-primary font-semibold rounded-lg hover:bg-primary hover:text-white active:scale-[0.98] transition-all duration-200 text-center"
                >
                  Rörligt
                </button>
                <button
                  type="button"
                  onClick={() => openQuickAction("fixed")}
                  className="w-full py-3 px-6 bg-white border-2 border-primary text-primary font-semibold rounded-lg hover:bg-primary hover:text-white active:scale-[0.98] transition-all duration-200 text-center"
                >
                  Fastpris med prisgaranti
                </button>
              </div>
            </div>

            {/* Provider Comparison - "Bästa alternativen" is sticky when scrolling */}
            {mockBillData && savings && (
              <ProviderComparison 
                billData={mockBillData} 
                savings={savings} 
                hideSavings={true}
                enableConsumptionEntry={true}
                onRequestContact={handleScrollToContact}
                secondaryCta={{
                  label: "Ladda upp min faktura",
                  href: "/upload"
                }}
              />
            )}

            {/* Contact Form */}
            <div
              ref={contactFormRef}
              className="mt-8"
            >
              <ContactForm
                onSubmit={async (data) => {
                  try {
                    const response = await fetch('/api/leads', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                      },
                      body: JSON.stringify({
                        // Intresseanmälan, inte en analys: kunden har inte laddat upp
                        // någon faktura. Tidigare skickades en påhittad exempelfaktura
                        // (400 kWh, 1200 kr) som fick notisen att visa 0 kr besparing.
                        type: "interest",
                        email: data.email,
                        phone: data.phone,
                        name: data.name,
                        subscribeNewsletter: !!data.subscribeNewsletter,
                        interest: "Avtalsöversikten (/contracts)"
                      })
                    });

                    if (!response.ok) {
                      throw new Error('Kunde inte skicka förfrågan');
                    }

                    const result = await response.json();
                    console.log("Lead skapad:", result);
                  } catch (error) {
                    console.error("Fel vid skapande av lead:", error);
                    throw error; // Låt ContactForm hantera felet
                  }
                }}
              />
            </div>
          </div>
        )}

        {/* Info */}
        <div
          className="mt-12 text-center text-sm text-muted"
        >
          <p>🔒 Din information behandlas enligt GDPR</p>
          <p className="mt-2">Priser baseras på aktuella marknadspriser och kan variera</p>
        </div>
      </div>
      </main>
      {salesysEmbed && (
        <SalesysEmbedModal
          open={!!salesysEmbed}
          onClose={() => setSalesysEmbed(null)}
          form={salesysEmbed.form}
          providerName={salesysEmbed.providerName}
          providerId={salesysEmbed.providerId}
          contractType={salesysEmbed.contractType}
          pageContext="contracts_quick"
          attributionReferrer={salesysEmbed.attributionReferrer}
          externalUrl={salesysEmbed.externalUrl}
        />
      )}
    </>
  );
}
