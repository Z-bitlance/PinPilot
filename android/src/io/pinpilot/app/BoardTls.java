package io.pinpilot.app;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.Socket;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Base64;
import java.util.Locale;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLPeerUnverifiedException;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManagerFactory;

/** Trust the exact board certificate provisioned out-of-band, never an arbitrary remote leaf. */
final class BoardTls {
    static final String HOST = "pinpilot.local";
    private final X509Certificate certificate;

    private BoardTls(X509Certificate certificate) throws GeneralSecurityException {
        certificate.checkValidity();
        if (certificate.getBasicConstraints() != -1) throw new GeneralSecurityException("Expected leaf");
        this.certificate = certificate;
    }

    static BoardTls parse(String pem) throws GeneralSecurityException {
        if (pem.length() > 8192 || !pem.trim().matches(
                "-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\\r\\n]+-----END CERTIFICATE-----"))
            throw new GeneralSecurityException("Expected exactly one public certificate");
        byte[] der = Base64.getDecoder().decode(pem.trim()
                .replace("-----BEGIN CERTIFICATE-----", "")
                .replace("-----END CERTIFICATE-----", "")
                .replace("\n","").replace("\r",""));
        X509Certificate cert = (X509Certificate)CertificateFactory.getInstance("X.509")
                .generateCertificate(new ByteArrayInputStream(der));
        if (!MessageDigest.isEqual(der, cert.getEncoded()))
            throw new GeneralSecurityException("Trailing data");
        return new BoardTls(cert);
    }

    String fingerprint() throws GeneralSecurityException {
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded());
        StringBuilder s = new StringBuilder();
        for (byte b : hash) s.append(String.format(Locale.US, "%02x", b & 255));
        return s.toString();
    }

    Socket handshake(Socket raw) throws IOException, GeneralSecurityException {
        certificate.checkValidity();
        KeyStore store = KeyStore.getInstance(KeyStore.getDefaultType());
        store.load(null, null);
        store.setCertificateEntry("board", certificate);
        TrustManagerFactory factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        factory.init(store);
        SSLContext context = SSLContext.getInstance("TLS");
        context.init(null, factory.getTrustManagers(), null);
        SSLSocket tls = (SSLSocket)context.getSocketFactory().createSocket(raw, HOST, raw.getPort(), true);
        SSLParameters parameters = tls.getSSLParameters();
        parameters.setEndpointIdentificationAlgorithm("HTTPS");
        tls.setSSLParameters(parameters);
        tls.startHandshake();
        byte[] peer = tls.getSession().getPeerCertificates()[0].getEncoded();
        if (!MessageDigest.isEqual(peer, certificate.getEncoded()))
            throw new SSLPeerUnverifiedException("Board identity mismatch");
        return tls;
    }
}
