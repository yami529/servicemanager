import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowRight, Download, Smartphone } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

export default function TransferFallbackPage() {
    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
            <Card className="w-full max-w-md shadow-lg">
                <CardHeader className="text-center">
                    <div className="mx-auto bg-primary/10 w-16 h-16 rounded-full flex items-center justify-center mb-4">
                        <Smartphone className="w-8 h-8 text-primary" />
                    </div>
                    <CardTitle className="text-2xl font-bold text-primary">FDH Mobile</CardTitle>
                    <CardDescription>
                        Seamless Secure Banking
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-center">
                    <p className="text-muted-foreground">
                        You scannned a payment QR code. To complete this transaction, please open the FDH Mobile app.
                    </p>

                    <div className="grid gap-3">
                        <Button className="w-full" asChild>
                            <Link href="fdhmobile://transfer">
                                Opens App
                            </Link>
                        </Button>
                    </div>
                </CardContent>
                <CardFooter className="flex flex-col gap-4 border-t pt-6">
                    <p className="text-sm text-muted-foreground">Don't have the app installed?</p>
                    <div className="grid grid-cols-2 gap-4 w-full">
                        <Button variant="outline" className="w-full gap-2" asChild>
                            <Link href="https://play.google.com/store/apps/details?id=com.fdh.mobile.qrpay" target="_blank">
                                <Download className="w-4 h-4" />
                                Android
                            </Link>
                        </Button>
                        <Button variant="outline" className="w-full gap-2" asChild>
                            <Link href="https://apps.apple.com/mw/app/fdh-mobile/id123456789" target="_blank">
                                <Download className="w-4 h-4" />
                                iOS
                            </Link>
                        </Button>
                    </div>
                </CardFooter>
            </Card>
        </div>
    );
}
