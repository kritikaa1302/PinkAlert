import 'dart:async';
import 'dart:convert';
import 'dart:ui';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_background_service/flutter_background_service.dart';
import 'package:flutter_background_service_android/flutter_background_service_android.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:geolocator/geolocator.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

const pink = Color(0xFF8B4A6A);
const defaultApi = String.fromEnvironment('PINKALERT_API', defaultValue: 'http://10.0.2.2:5000/api');
final localNotifications = FlutterLocalNotificationsPlugin();

Future<void> _openTrackingFromMessage(RemoteMessage message) async {
  final link = message.data['trackingUrl'];
  if (link is String && link.startsWith('https://')) {
    await launchUrl(Uri.parse(link), mode: LaunchMode.externalApplication);
  }
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await Firebase.initializeApp();
    const androidInit = AndroidInitializationSettings('@drawable/ic_launcher');
    await localNotifications.initialize(const InitializationSettings(android: androidInit));
    const channel = AndroidNotificationChannel('pinkalert_emergency', 'PinkAlert emergency alerts', description: 'High priority SOS alerts from trusted guardians', importance: Importance.max, playSound: true);
    await localNotifications.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()?.createNotificationChannel(channel);
    FirebaseMessaging.onMessage.listen((message) {
      localNotifications.show(message.hashCode, message.notification?.title ?? 'PinkAlert SOS', message.notification?.body ?? 'An emergency alert needs your attention', const NotificationDetails(android: AndroidNotificationDetails('pinkalert_emergency', 'PinkAlert emergency alerts', importance: Importance.max, priority: Priority.max, playSound: true)));
    });
    FirebaseMessaging.onMessageOpenedApp.listen(_openTrackingFromMessage);
    final initialMessage = await FirebaseMessaging.instance.getInitialMessage();
    if (initialMessage != null) {
      await _openTrackingFromMessage(initialMessage);
    }
  } catch (_) { /* Add Firebase platform config to enable FCM. */ }
  // The foreground-service notification channel MUST exist before the service starts,
  // otherwise Android kills the app with "Bad notification for startForeground".
  await localNotifications.initialize(const InitializationSettings(android: AndroidInitializationSettings('@drawable/ic_launcher')));
  await localNotifications.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()?.createNotificationChannel(
    const AndroidNotificationChannel('pinkalert_emergency_location', 'PinkAlert live location', description: 'Shown while SOS location sharing is active', importance: Importance.low));
  await configureLocationService();
  runApp(const PinkAlertApp());
}

Future<void> configureLocationService() async {
  final service = FlutterBackgroundService();
  await service.configure(
    androidConfiguration: AndroidConfiguration(
      onStart: locationServiceEntry,
      autoStart: false,
      isForegroundMode: true,
      notificationChannelId: 'pinkalert_emergency_location',
      initialNotificationTitle: 'PinkAlert SOS is active',
      initialNotificationContent: 'Sharing your live location with your guardians',
      foregroundServiceNotificationId: 7301,
    ),
    iosConfiguration: IosConfiguration(autoStart: false, onForeground: locationServiceEntry),
  );
}

@pragma('vm:entry-point')
void locationServiceEntry(ServiceInstance service) async {
  DartPluginRegistrant.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  Timer.periodic(const Duration(seconds: 10), (timer) async {
    if (service is AndroidServiceInstance) {
      await service.setForegroundNotificationInfo(title: 'PinkAlert SOS is active', content: 'Updating your location for guardians');
    }
    final api = prefs.getString('apiBase') ?? defaultApi;
    final auth = prefs.getString('authToken');
    final sosId = prefs.getString('activeSosId');
    if (auth == null || sosId == null) { timer.cancel(); service.stopSelf(); return; }
    try {
      final permission = await Geolocator.checkPermission();
      if (permission != LocationPermission.always && permission != LocationPermission.whileInUse) return;
      final pos = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high));
      await http.post(Uri.parse('$api/sos/$sosId/location'), headers: {
        'Content-Type': 'application/json', 'Authorization': 'Bearer $auth'
      }, body: jsonEncode({'latitude': pos.latitude, 'longitude': pos.longitude, 'accuracy': pos.accuracy, 'speed': pos.speed, 'heading': pos.heading})).timeout(const Duration(seconds: 12));
    } catch (_) { /* Keep service alive; next interval retries when connectivity returns. */ }
  });
  service.on('stopTracking').listen((_) { service.stopSelf(); });
}

class PinkAlertApp extends StatelessWidget {
  const PinkAlertApp({super.key});
  @override Widget build(BuildContext context) => MaterialApp(title: 'PinkAlert', debugShowCheckedModeBanner: false, theme: ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: pink), useMaterial3: true), home: const HomePage());
}

class HomePage extends StatefulWidget { const HomePage({super.key}); @override State<HomePage> createState() => _HomePageState(); }
class _HomePageState extends State<HomePage> {
  final email = TextEditingController(); final password = TextEditingController(); final api = TextEditingController(text: defaultApi); final trackingToken = TextEditingController();
  bool busy = false; String? authToken; String? activeSosId; String message = 'Sign in to PinkAlert to enable emergency tracking.';
  @override void initState() { super.initState(); _restore(); }
  Future<void> _restore() async { final p = await SharedPreferences.getInstance(); setState(() { authToken = p.getString('authToken'); activeSosId = p.getString('activeSosId'); api.text = p.getString('apiBase') ?? defaultApi; }); }
  Future<void> _login() async {
    setState(() { busy = true; message = 'Signing in…'; });
    try { final base = api.text.trim().replaceAll(RegExp(r'/$'), ''); final r = await http.post(Uri.parse('$base/auth/login'), headers: {'Content-Type':'application/json'}, body: jsonEncode({'email':email.text.trim(),'password':password.text})); final d = jsonDecode(r.body); if (r.statusCode >= 300) throw Exception(d['message'] ?? 'Login failed'); final token = d['data']['token']; final p = await SharedPreferences.getInstance(); await p.setString('authToken', token); await p.setString('apiBase', base); setState(() { authToken = token; message = 'Signed in. You can now activate SOS.'; }); }
    catch (e) { setState(() => message = e.toString()); } finally { setState(() => busy = false); }
  }
  Future<Position> _position() async {
    if (!await Geolocator.isLocationServiceEnabled()) throw Exception('Turn on Location Services first.');
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) throw Exception('Location permission is required.');
    return Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high));
  }
  Future<void> _startSos() async {
    if (authToken == null) return;
    setState(() { busy = true; message = 'Getting GPS location and sending SOS…'; });
    try { final pos = await _position(); final p = await SharedPreferences.getInstance(); final base = api.text.trim().replaceAll(RegExp(r'/$'), ''); final r = await http.post(Uri.parse('$base/sos/trigger'), headers: {'Content-Type':'application/json','Authorization':'Bearer $authToken'}, body: jsonEncode({'latitude':pos.latitude,'longitude':pos.longitude,'accuracy':pos.accuracy,'notes':'SOS triggered from PinkAlert Flutter app'})); final d = jsonDecode(r.body); if (r.statusCode >= 300 && d['data']?['_id'] == null) throw Exception(d['message'] ?? 'SOS failed'); final id = d['data']['_id']; await p.setString('activeSosId', id); setState(() { activeSosId = id; message = '${d['message']} Background location sharing is starting.'; }); await Geolocator.requestPermission(); await FlutterBackgroundService().startService(); }
    catch (e) { setState(() => message = e.toString()); } finally { setState(() => busy = false); }
  }
  Future<void> _stopSos() async {
    if (activeSosId == null || authToken == null) return;
    setState(() { busy = true; });
    try { final p = await SharedPreferences.getInstance(); final base = api.text.trim().replaceAll(RegExp(r'/$'), ''); await http.put(Uri.parse('$base/sos/$activeSosId/resolve'), headers: {'Authorization':'Bearer $authToken'}); await p.remove('activeSosId'); FlutterBackgroundService().invoke('stopTracking'); setState(() { activeSosId = null; message = 'SOS resolved. Live tracking has stopped.'; }); }
    catch (e) { setState(() => message = 'Could not resolve SOS: $e'); } finally { setState(() => busy = false); }
  }
  Future<void> _enableGuardianPush() async {
    setState(() { busy = true; });
    try { final settings = await FirebaseMessaging.instance.requestPermission(alert: true, badge: true, sound: true); if (settings.authorizationStatus == AuthorizationStatus.denied) throw Exception('Notification permission was denied.'); final fcm = await FirebaseMessaging.instance.getToken(); if (fcm == null) throw Exception('Firebase did not return a device token.'); final token = trackingToken.text.trim(); if (token.isEmpty) throw Exception('Paste the token from the PinkAlert live tracking URL.'); final base = api.text.trim().replaceAll(RegExp(r'/$'), ''); final r = await http.post(Uri.parse('$base/sos/track/$token/push-token'), headers: {'Content-Type':'application/json'}, body: jsonEncode({'fcmToken':fcm})); final d = jsonDecode(r.body); if (r.statusCode >= 300) throw Exception(d['message'] ?? 'Could not register device'); setState(() => message = 'This guardian device is registered for future PinkAlert emergency push alerts.'); }
    catch (e) { setState(() => message = e.toString()); } finally { setState(() => busy = false); }
  }
  @override Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: const Text('PinkAlert Safety')), body: ListView(padding: const EdgeInsets.all(20), children: [
    const Icon(Icons.shield_moon, size: 54, color: pink), const SizedBox(height: 8), Text(message, textAlign: TextAlign.center), const SizedBox(height: 20),
    TextField(controller: api, decoration: const InputDecoration(labelText: 'Backend API URL', hintText: 'https://your-api.example.com/api')),
    if (authToken == null) ...[const SizedBox(height: 12), TextField(controller: email, decoration: const InputDecoration(labelText: 'Email')), TextField(controller: password, obscureText: true, decoration: const InputDecoration(labelText: 'Password')), const SizedBox(height: 16), FilledButton(onPressed: busy ? null : _login, child: const Text('Sign in'))] else ...[
      const SizedBox(height: 18), Container(padding: const EdgeInsets.all(14), decoration: BoxDecoration(color: Colors.red.shade50, borderRadius: BorderRadius.circular(14)), child: Column(children: [Text(activeSosId == null ? 'Emergency assistance' : 'SOS ACTIVE', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18)), const SizedBox(height: 12), SizedBox(width: double.infinity, child: FilledButton.icon(style: FilledButton.styleFrom(backgroundColor: activeSosId == null ? Colors.red.shade700 : Colors.green.shade700), onPressed: busy ? null : (activeSosId == null ? _startSos : _stopSos), icon: Icon(activeSosId == null ? Icons.sos : Icons.check_circle), label: Text(activeSosId == null ? 'ACTIVATE SOS' : 'STOP SOS')))])),
      TextButton(onPressed: () async { final p = await SharedPreferences.getInstance(); await p.remove('authToken'); setState(() { authToken = null; message = 'Signed out.'; }); }, child: const Text('Sign out'))
    ], const SizedBox(height: 26), const Text('Guardian push setup', style: TextStyle(fontWeight: FontWeight.bold)), const Text('A guardian can paste the token from a live SOS tracking link here to register this device for future push alerts.'), TextField(controller: trackingToken, decoration: const InputDecoration(labelText: 'Tracking token (from /track/…)')), const SizedBox(height: 10), OutlinedButton(onPressed: busy ? null : _enableGuardianPush, child: const Text('Enable guardian push alerts')), const SizedBox(height: 24), const Text('Safety note: Keep location permission enabled. Android may require “Allow all the time” for reliable background location. This app cannot guarantee delivery when the phone is powered off, GPS is unavailable, or there is no network.', style: TextStyle(fontSize: 12, color: Colors.black54))]));
}
