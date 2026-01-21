import { useTranslation } from 'react-i18next';
import { LogIn, Key, Shield, AlertCircle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';

interface AuthPromptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectOAuth: () => void;
  onSelectApiKey: () => void;
}

export function AuthPromptDialog({
  open,
  onOpenChange,
  onSelectOAuth,
  onSelectApiKey,
}: AuthPromptDialogProps) {
  const { t } = useTranslation('onboarding');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex justify-center mb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
              <Shield className="h-6 w-6 text-primary" />
            </div>
          </div>
          <DialogTitle className="text-center">{t('authChoice.title')}</DialogTitle>
          <DialogDescription className="text-center">
            {t('authChoice.description')}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          <Card 
            className="cursor-pointer hover:bg-accent/5 transition-colors border-border hover:border-primary/50"
            onClick={() => {
              onSelectOAuth();
              onOpenChange(false);
            }}
          >
            <CardContent className="p-4 flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <LogIn className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-medium text-sm">{t('authChoice.oauth.title')}</h4>
                <p className="text-xs text-muted-foreground mt-1">
                  {t('authChoice.oauth.description')}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card 
            className="cursor-pointer hover:bg-accent/5 transition-colors border-border hover:border-primary/50"
            onClick={() => {
              onSelectApiKey();
              onOpenChange(false);
            }}
          >
            <CardContent className="p-4 flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Key className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-medium text-sm">{t('authChoice.apikey.title')}</h4>
                <p className="text-xs text-muted-foreground mt-1">
                  {t('authChoice.apikey.description')}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-lg">
          <AlertCircle className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
          <p className="text-[11px] text-muted-foreground">
            {t('authChoice.help')}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
